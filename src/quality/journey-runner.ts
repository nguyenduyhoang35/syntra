import { redactText } from '../shared/redact';
import type { BrowserSession } from './browser-session';

/** Contract `urn:syntra:contracts:v1:journey` (catalog/schemas/journey.schema.json). */
export type JourneyValue = string | { env: string };
export type JourneyStep =
  | { goto: string; timeoutMs?: number }
  | { click: string; timeoutMs?: number }
  | { fill: string; value: JourneyValue; timeoutMs?: number }
  | { expectText: string; timeoutMs?: number }
  | { expectVisible: string; timeoutMs?: number }
  | { expectUrl: string; timeoutMs?: number }
  | { screenshot: string };

export interface Journey {
  schemaVersion: 'journey/v1';
  id: string;
  title: string;
  steps: JourneyStep[];
  allowConsole?: string[];
  allowRequests?: string[];
}

export interface StepResult {
  /** What was done, without values: `fill #password`. */
  step: string;
  status: 'PASS' | 'FAIL' | 'NOT_RUN';
  durationMs: number;
  detail: string | null;
}

export interface JourneyResult {
  id: string;
  title: string;
  status: 'PASS' | 'FAIL';
  steps: StepResult[];
  /** Console errors and page exceptions that no allow pattern accepts. */
  consoleErrors: string[];
  /** Failed requests (`METHOD url status`) that no allow pattern accepts. */
  failedRequests: string[];
  /** Accepted by an allow pattern; reported, not failed. */
  allowed: string[];
  screenshots: Array<{ name: string; png: Buffer }>;
}

export interface JourneyEnvironment {
  /** Turns a `goto` value into a URL; throws with a reason when it cannot. */
  resolveUrl: (target: string) => string;
  /** Values of `{env}` references. */
  env: Record<string, string | undefined>;
  /** The gate's deadline (epoch ms). */
  deadline: number;
  signal?: AbortSignal;
}

export const DEFAULT_STEP_TIMEOUT = 10_000;
const POLL_MS = 100;
const SETTLE_QUIET_MS = 250;
const SETTLE_MAX_MS = 3_000;
const KEPT = 50;
const MESSAGE_CHARS = 300;

/** Finds an element by CSS selector, or by `text=` among links, buttons and labels; and tells if it is shown. */
const FIND = `function __find(s){if(s.indexOf('text=')===0){var t=s.slice(5).trim(),c=document.querySelectorAll('a,button,[role=button],[role=link],[role=tab],[role=menuitem],input[type=submit],input[type=button],label,summary');for(var i=0;i<c.length;i++){var v=(c[i].innerText||c[i].value||'').trim();if(v===t)return c[i]}return null}return document.querySelector(s)}function __shown(e){if(!e)return false;var r=e.getBoundingClientRect(),st=getComputedStyle(e);return r.width>0&&r.height>0&&st.visibility!=='hidden'&&st.display!=='none'}`;

export function describeStep(step: JourneyStep): string {
  if ('goto' in step) return `goto ${step.goto}`;
  if ('click' in step) return `click ${step.click}`;
  if ('fill' in step) return `fill ${step.fill}`;
  if ('expectText' in step) return `expect text ${JSON.stringify(step.expectText)}`;
  if ('expectVisible' in step) return `expect visible ${step.expectVisible}`;
  if ('expectUrl' in step) return `expect url ${step.expectUrl}`;
  return `screenshot ${step.screenshot}`;
}

/** Environment variables a journey needs and that are not set. */
export function missingEnv(journey: Journey, env: Record<string, string | undefined>): string[] {
  return [...new Set(journey.steps.flatMap((step) => ('fill' in step && typeof step.value === 'object' && env[step.value.env] === undefined ? [step.value.env] : [])))];
}

const short = (text: string) => {
  const clean = redactText(text.replace(/\s+/g, ' ').trim()).text;
  return clean.length > MESSAGE_CHARS ? `${clean.slice(0, MESSAGE_CHARS)}…` : clean;
};

/** Query strings may carry tokens; requests are reported by origin and path only. */
const withoutQuery = (url: string) => url.replace(/[?#].*$/, '');

class StepError extends Error {}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Params = Record<string, unknown>;

/** Console errors, failed requests and the requests still open, for one page session. */
class PageSignals {
  readonly consoleMessages: string[] = [];
  readonly requestFailures: string[] = [];
  readonly inflight = new Map<string, string>();
  private readonly offs: Array<() => void>;

  constructor(browser: BrowserSession, session: string) {
    const mine = (handler: (params: Params) => void) => (params: Params, from: string | undefined) => from === session && handler(params);
    this.offs = [
      browser.on('Runtime.consoleAPICalled', mine((params) => this.onConsole(params))),
      browser.on('Runtime.exceptionThrown', mine((params) => this.onException(params))),
      browser.on('Log.entryAdded', mine((params) => this.onLog(params))),
      browser.on('Network.requestWillBeSent', mine((params) => this.onRequest(params))),
      browser.on('Network.responseReceived', mine((params) => this.onResponse(params))),
      browser.on('Network.loadingFinished', mine((params) => void this.inflight.delete(params.requestId as string))),
      browser.on('Network.loadingFailed', mine((params) => this.onLoadingFailed(params))),
    ];
  }

  dispose(): void {
    for (const off of this.offs) off();
  }

  private onConsole(params: Params): void {
    if (params.type !== 'error' && params.type !== 'assert') return;
    const args = (params.args as Array<{ value?: unknown; description?: string; type: string }> | undefined) ?? [];
    this.consoleMessages.push(`console.${String(params.type)}: ${short(args.map((arg) => (typeof arg.value === 'string' || typeof arg.value === 'number' || typeof arg.value === 'boolean' ? String(arg.value) : (arg.description ?? arg.type))).join(' '))}`);
  }

  private onException(params: Params): void {
    const details = params.exceptionDetails as { text?: string; exception?: { description?: string } } | undefined;
    this.consoleMessages.push(`uncaught: ${short((details?.exception?.description ?? details?.text ?? 'exception').split('\n')[0]!)}`);
  }

  private onLog(params: Params): void {
    const entry = params.entry as { level?: string; source?: string; text?: string } | undefined;
    if (entry?.level === 'error' && !['network', 'javascript', 'console-api'].includes(entry.source ?? '')) this.consoleMessages.push(`${entry.source ?? 'log'}: ${short(entry.text ?? '')}`);
  }

  private onRequest(params: Params): void {
    const request = params.request as { method: string; url: string };
    // The icon the browser asks for by itself is not a request of the page.
    const browserIcon = params.type === 'Other' && /\/favicon\.ico$/.test(withoutQuery(request.url));
    if (!/^data:|^blob:/.test(request.url) && !browserIcon) this.inflight.set(params.requestId as string, `${request.method} ${withoutQuery(request.url)}`);
  }

  private onResponse(params: Params): void {
    const response = params.response as { status: number };
    const request = this.inflight.get(params.requestId as string);
    if (request && response.status >= 400) this.requestFailures.push(`${request} ${response.status}`);
  }

  private onLoadingFailed(params: Params): void {
    const request = this.inflight.get(params.requestId as string);
    this.inflight.delete(params.requestId as string);
    if (!request || params.canceled === true) return;
    const reason = typeof params.blockedReason === 'string' ? params.blockedReason : typeof params.errorText === 'string' ? params.errorText : 'failed';
    this.requestFailures.push(`${request} ${reason}`);
  }
}

/** One page of the journey: script evaluation, polling, and the action of each step kind. */
class JourneyPage {
  constructor(
    private readonly browser: BrowserSession,
    private readonly session: string,
    private readonly environment: JourneyEnvironment,
    private readonly signals: PageSignals,
  ) {}

  private send(method: string, params: Params = {}, timeoutMs?: number) {
    return this.browser.send(method, params, this.session, timeoutMs);
  }

  async enable(): Promise<void> {
    await Promise.all([this.send('Page.enable'), this.send('Runtime.enable'), this.send('Network.enable'), this.send('Log.enable')]);
  }

  private async evaluate(expression: string): Promise<unknown> {
    const answer = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    const thrown = answer.exceptionDetails as { exception?: { description?: string }; text?: string } | undefined;
    if (thrown) throw new StepError((thrown.exception?.description ?? thrown.text ?? 'script error').split('\n')[0]);
    return (answer.result as { value?: unknown } | undefined)?.value;
  }

  /** Polls until the expression gives a truthy value; the last value explains a timeout. */
  private async until(expression: string, timeoutMs: number, what: string): Promise<unknown> {
    const end = Date.now() + timeoutMs;
    for (;;) {
      if (this.environment.signal?.aborted) throw new StepError('cancelled');
      const value = await this.evaluate(expression);
      if (value) return value;
      if (Date.now() >= end) throw new StepError(`${what} within ${timeoutMs} ms`);
      await sleep(POLL_MS);
    }
  }

  /** Waits until no request of the page has been open for a short while (bounded). */
  async settle(): Promise<void> {
    const end = Date.now() + SETTLE_MAX_MS;
    let quietSince = Date.now();
    while (Date.now() < end) {
      if (this.signals.inflight.size) quietSince = Date.now();
      else if (Date.now() - quietSince >= SETTLE_QUIET_MS) return;
      await sleep(50);
    }
  }

  async screenshot(): Promise<Buffer> {
    return Buffer.from((await this.send('Page.captureScreenshot', { format: 'png' })).data as string, 'base64');
  }

  /** Runs one step; returns the screenshot name of a screenshot step, else null. */
  async perform(step: JourneyStep): Promise<string | null> {
    const timeoutMs = Math.min(('timeoutMs' in step && step.timeoutMs) || DEFAULT_STEP_TIMEOUT, Math.max(0, this.environment.deadline - Date.now()));
    if (timeoutMs <= 0) throw new StepError('the gate ran out of time');
    if ('goto' in step) await this.goto(this.environment.resolveUrl(step.goto), timeoutMs);
    else if ('click' in step) await this.click(step.click, timeoutMs);
    else if ('fill' in step) await this.fill(step.fill, step.value, timeoutMs);
    else if ('expectText' in step) await this.until(`!!document.body&&document.body.innerText.indexOf(${JSON.stringify(step.expectText)})>=0`, timeoutMs, 'the text did not appear');
    else if ('expectVisible' in step) await this.until(`(function(){${FIND} return __shown(__find(${JSON.stringify(step.expectVisible)}))})()`, timeoutMs, `${step.expectVisible} was not shown`);
    else if ('expectUrl' in step) await this.expectUrl(step.expectUrl, timeoutMs);
    else return step.screenshot;
    return null;
  }

  private async goto(url: string, timeoutMs: number): Promise<void> {
    const loaded = this.browser.once('Page.loadEventFired', this.session, timeoutMs);
    const navigation = await this.send('Page.navigate', { url }, timeoutMs);
    if (typeof navigation.errorText === 'string' && navigation.errorText) {
      loaded.catch(() => undefined);
      throw new StepError(`cannot open ${withoutQuery(url)}: ${navigation.errorText}`);
    }
    if (navigation.loaderId) await loaded.catch(() => Promise.reject(new StepError(`${withoutQuery(url)} did not finish loading within ${timeoutMs} ms`)));
    else loaded.catch(() => undefined);
  }

  private async click(selector: string, timeoutMs: number): Promise<void> {
    const point = (await this.until(`(function(){${FIND} var e=__find(${JSON.stringify(selector)});if(!__shown(e)||e.disabled)return null;e.scrollIntoView({block:'center',inline:'center'});var r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`, timeoutMs, `${selector} was not shown and enabled`)) as { x: number; y: number };
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await this.send('Input.dispatchMouseEvent', { type, x: point.x, y: point.y, button: 'left', clickCount: 1 });
  }

  private async fill(selector: string, given: JourneyValue, timeoutMs: number): Promise<void> {
    const value = typeof given === 'string' ? given : this.environment.env[given.env];
    if (value === undefined) throw new StepError(`environment variable ${(given as { env: string }).env} is not set`);
    const kind = await this.until(`(function(){${FIND} var e=__find(${JSON.stringify(selector)});if(!__shown(e)||e.disabled||e.readOnly)return null;e.focus();if(e.tagName==='SELECT')return 'select';if(e.select)e.select();else document.execCommand('selectAll');return 'text'})()`, timeoutMs, `${selector} was not shown and editable`);
    if (kind === 'select') {
      const located = `(function(){${FIND} return __find(${JSON.stringify(selector)})})()`;
      const chosen = await this.evaluate(`(function(){var e=${located},v=${JSON.stringify(value)};for(var i=0;i<e.options.length;i++){var o=e.options[i];if(o.value===v||o.text.trim()===v){e.value=o.value;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return true}}return false})()`);
      if (!chosen) throw new StepError(`${selector} has no such option`);
    } else if (value === '') {
      for (const type of ['keyDown', 'keyUp']) await this.send('Input.dispatchKeyEvent', { type, key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 });
    } else {
      await this.send('Input.insertText', { text: value });
    }
  }

  private async expectUrl(address: string, timeoutMs: number): Promise<void> {
    const expected = JSON.stringify(address);
    const check = address.startsWith('/') ? `location.pathname===${expected}` : `location.href.indexOf(${expected})===0`;
    try {
      await this.until(check, timeoutMs, 'the page did not reach the address');
    } catch (error) {
      throw new StepError(`${(error as Error).message}; it is at ${withoutQuery(String(await this.evaluate('location.href')))}`);
    }
  }
}

interface StepsRun {
  steps: StepResult[];
  screenshots: JourneyResult['screenshots'];
  failed: boolean;
}

/** Runs the steps in order; after the first failure the rest are NOT_RUN. Ends with a screenshot of the page. */
async function runSteps(page: JourneyPage, journeySteps: readonly JourneyStep[]): Promise<StepsRun> {
  const run: StepsRun = { steps: [], screenshots: [], failed: false };
  await page.enable();
  for (const step of journeySteps) {
    if (run.failed) {
      run.steps.push({ step: describeStep(step), status: 'NOT_RUN', durationMs: 0, detail: null });
      continue;
    }
    const started = Date.now();
    try {
      const shot = await page.perform(step);
      await page.settle();
      if (shot) run.screenshots.push({ name: shot, png: await page.screenshot() });
      run.steps.push({ step: describeStep(step), status: 'PASS', durationMs: Date.now() - started, detail: null });
    } catch (error) {
      run.failed = true;
      run.steps.push({ step: describeStep(step), status: 'FAIL', durationMs: Date.now() - started, detail: short((error as Error).message) });
    }
  }
  await page.settle();
  run.screenshots.push({ name: run.failed ? 'failed' : 'final', png: await page.screenshot() });
  return run;
}

const matcher = (patterns: string[] | undefined) => {
  const compiled = (patterns ?? []).map((pattern) => new RegExp(pattern));
  return (text: string) => compiled.some((pattern) => pattern.test(text));
};

/** The journey's result: FAIL on a failed step, or on a console error or failed request its allow patterns do not accept. */
function judgeJourney(journey: Journey, run: StepsRun, signals: PageSignals): JourneyResult {
  const consoleAllowed = matcher(journey.allowConsole);
  const requestAllowed = matcher(journey.allowRequests);
  const consoleErrors = [...new Set(signals.consoleMessages)].filter((text) => !consoleAllowed(text));
  const failedRequests = [...new Set(signals.requestFailures)].filter((text) => !requestAllowed(text));
  const allowed = [...new Set([...signals.consoleMessages.filter(consoleAllowed), ...signals.requestFailures.filter(requestAllowed)])];
  return {
    id: journey.id,
    title: journey.title,
    status: run.failed || consoleErrors.length || failedRequests.length ? 'FAIL' : 'PASS',
    steps: run.steps,
    consoleErrors: consoleErrors.slice(0, KEPT),
    failedRequests: failedRequests.slice(0, KEPT),
    allowed: allowed.slice(0, KEPT),
    screenshots: run.screenshots,
  };
}

/** One journey in its own browser context (cookies and storage are not shared between journeys), disposed afterwards whatever happens. */
export async function runJourney(browser: BrowserSession, journey: Journey, environment: JourneyEnvironment): Promise<JourneyResult> {
  const { browserContextId } = await browser.send('Target.createBrowserContext', { disposeOnDetach: true });
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
  const session = sessionId as string;
  const signals = new PageSignals(browser, session);
  let run: StepsRun;
  try {
    run = await runSteps(new JourneyPage(browser, session, environment, signals), journey.steps);
  } finally {
    signals.dispose();
    await browser.send('Target.disposeBrowserContext', { browserContextId }).catch(() => undefined);
  }
  return judgeJourney(journey, run, signals);
}
