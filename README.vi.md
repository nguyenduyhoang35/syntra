<div align="center">

# Syntra

### Rule, skill và agent kỹ thuật cho Claude Code và Codex, cài dạng gốc và gỡ lại được

[![CI](https://github.com/nguyenduyhoang35/syntra/actions/workflows/ci.yml/badge.svg)](https://github.com/nguyenduyhoang35/syntra/actions/workflows/ci.yml)
[![Templates](https://github.com/nguyenduyhoang35/syntra/actions/workflows/templates.yml/badge.svg)](https://github.com/nguyenduyhoang35/syntra/actions/workflows/templates.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node](https://img.shields.io/badge/Node-20%20%7C%2022%20%7C%2024-339933?logo=node.js&logoColor=white)](https://nodejs.org)

**[English](README.md)** | **Tiếng Việt**

</div>

Syntra trang bị cho agent viết code của bạn bộ rule, skill, agent và workflow của một đội kỹ sư giàu
kinh nghiệm, đúng với ngôn ngữ dự án đang dùng, và đặt rào chắn quanh những gì agent được làm. Syntra
ghi cấu hình gốc của từng công cụ (`.claude/` cho Claude Code; `AGENTS.md`, `.agents/` và `.codex/`
cho Codex) và quản lý nó như một phụ thuộc: mọi thay đổi đều xem trước được, cập nhật được và hoàn
tác được.

## Vì sao dùng Syntra

- **Gốc cho cả hai công cụ.** Một catalog có phiên bản trở thành rule, skill, agent và slash command
  của Claude Code, và `AGENTS.md`, skill, agent, cấu hình của Codex.
- **Chỉ cài thứ dự án cần.** Syntra nhận diện stack và cài đúng language pack tương ứng. Rule theo
  ngôn ngữ chỉ nạp khi agent đụng tới tệp đó, nên phần ngữ cảnh luôn nạp vẫn nhỏ.
- **Cài an toàn.** Mọi thay đổi hiện dưới dạng diff trước và được sao lưu; `rollback` khôi phục đúng
  từng byte trạng thái trước đó. Tệp bạn đã sửa không bao giờ bị ghi đè: bản mới được ghi cạnh bản
  của bạn.
- **Rào chắn.** Một policy hook kiểm các lệnh shell và các lần sửa tệp mà agent làm qua công cụ của
  host. Lệnh phá huỷ (`rm -rf`, `git push --force`, `DROP TABLE`) và lệnh phát hành (`npm publish`,
  `cargo publish`, `docker push`, …) cần bạn duyệt; ghi một định dạng credential đã biết thì bị chặn.
  Thao tác nào hook không kiểm được thì bị chặn, không cho qua.
- **Bằng chứng, không phải lời hứa.** Quality gate chạy chính build, test, linter, coverage và kiểm
  tra phụ thuộc của dự án, rồi ghi lại kết quả. Thứ gì không kiểm được thì báo `NOT_VERIFIED`, không
  bao giờ báo đạt.
- **Sửa rồi thì không hỏng lại.** Regression gate so phần việc của bạn với nhánh xuất phát: không test
  nào đang đạt được phép trượt, bị bỏ qua hay biến mất, bản sửa lỗi phải kèm test trượt khi chưa
  sửa, và coverage không được giảm.

## Cài đặt

Syntra chưa phát hành lên npm. Chạy từ mã nguồn (Node.js 20 trở lên):

```bash
git clone https://github.com/nguyenduyhoang35/syntra.git
cd syntra
npm ci
npm run build
```

Rồi trỏ CLI vào dự án của bạn:

```bash
node bin/cli.js diff ../my-project                # xem mọi thay đổi; không ghi gì
node bin/cli.js setup ../my-project --yes         # áp dụng (mặc định cho Claude Code)
node bin/cli.js setup ../my-project --adapter claude-code,codex --yes
node bin/cli.js create my-api -t backend -f nestjs -y   # dự án mới từ template
```

Khi đã phát hành, chạy `npx create-syntra <lệnh>`. Đừng chạy `npx syntra`: tên đó trên npm
là gói của người khác.

Mở dự án bằng Claude Code hoặc Codex. Với Codex, hãy tin cậy (trust) dự án và duyệt hook bằng
`/hooks`: Codex chỉ nạp cấu hình dự án trong dự án đã được tin cậy.

## Lệnh

| Lệnh | Tác dụng |
|---|---|
| `setup [dir]` | Cài cấu hình (hỏi trước; `--yes` để áp dụng, `--dry-run` chỉ lập kế hoạch) |
| `diff [dir]` | Hiện mọi thay đổi dạng diff; không ghi gì |
| `update [dir]` | Chuyển sang catalog của phiên bản này; giữ nguyên phần bạn đã sửa |
| `doctor [dir]` | Kiểm bản cài theo manifest |
| `rollback [dir]` | Khôi phục trạng thái trước lần cài gần nhất |
| `gates run [dir]` | Chạy các quality gate bắt buộc và ghi bằng chứng |
| `create <name>` | Tạo dự án từ template: Express, NestJS, Next.js, Vite, Next.js + tRPC, Expo, React Native CLI |

Lập kế hoạch, phân tích ảnh hưởng, lượt chạy, báo cáo và cách ly khi chạy là các lệnh nâng cao:
`--help --all` liệt kê chúng, và [tài liệu CLI](docs/guides/cli-reference.md) có đủ mọi tuỳ chọn.

## Ngôn ngữ được hỗ trợ

| Stack | Hướng dẫn được cài | Gate có thể chạy |
|---|---|---|
| TypeScript / JavaScript | Rule TypeScript; skill Node, React, React Native và Prisma | script trong `package.json`, coverage (Istanbul), `npm audit` |
| Python | Rule Python, skill build | pytest, Ruff, mypy, coverage (pytest-cov), pip-audit |
| Go | Rule Go, skill build | `go build`, `go test`, `go vet`, coverage, govulncheck |
| Java, Kotlin | Rule Java và Kotlin, skill build JVM | build và test Maven hoặc Gradle, ktlint hoặc detekt, JaCoCo |
| Android | Rule Android, skill build | Gradle, Android Lint |
| C# / .NET | Rule C#, skill build .NET | `dotnet build`/`test`/`format`, coverlet, gói có lỗ hổng |
| Rust | Rule Rust, skill build | `cargo build`/`test`/`clippy`/`check`, cargo-llvm-cov, cargo-audit |
| PHP | Rule PHP, skill build | PHPUnit hoặc Pest, PHPStan, coverage, `composer audit` |
| Ruby | Rule Ruby, skill build | RSpec hoặc Minitest, RuboCop, SimpleCov, bundler-audit |
| Swift | Rule Swift, skill build | `swift build`/`test`, SwiftLint, coverage |
| Dart / Flutter | Rule Dart và Flutter, skill build | `flutter test`/`analyze` (hoặc `dart`), coverage |
| C / C++ | Rule C và C++, skill build | CMake và CTest |

Gate chỉ chạy công cụ mà dự án khai báo: dự án không dùng RuboCop thì không có gate RuboCop. Mọi dự
án đều có phần hướng dẫn chung (kiến trúc, thiết kế API, kiểm thử, bảo mật, quy trình Git, review
code) và các agent lập kế hoạch, triển khai, review và bảo mật.

## Những gì được cài

| | Claude Code | Codex |
|---|---|---|
| Chỉ dẫn | phần được quản lý trong `.claude/CLAUDE.md` | phần được quản lý trong `AGENTS.md` (giữ dưới 24 KiB) |
| Rule | `.claude/rules/` (rule theo ngôn ngữ gắn theo đường dẫn) | trong `AGENTS.md`; rule có phạm vi thành skill |
| Skill | `.claude/skills/` | `.agents/skills/` |
| Agent | `.claude/agents/` | `.codex/agents/*.toml` |
| Workflow | `/spec`, `/plan`, `/build`, `/test`, `/review`, … | skill gọi bằng `$spec`, `$plan`, … |
| An toàn | quyền `ask`/`deny` và policy hook trong `.claude/settings.json` | policy hook trong `.codex/hooks.json`; sandbox `workspace-write` với duyệt `on-request` |
| MCP server | `.mcp.json`, chỉ những server bạn bật | `[mcp_servers]` trong `.codex/config.toml`, chỉ những server bạn bật |

Mọi thứ được ghi đều nằm trong `.syntra/manifest.json` (nên commit tệp này). Bản sao lưu và
nhật ký giao dịch nằm cục bộ trong `.syntra/`.

## Catalog

Toàn bộ cấu hình lấy từ `catalog/`: các mục YAML được kiểm theo JSON Schema và chia thành các miền
năng lực, từ sản phẩm, thiết kế tới bảo mật, DevOps và dữ liệu.

<!-- catalog-summary:begin (generated by `npm run docs:summary`; do not edit) -->
| Catalog | Count |
|---|---|
| Domains | 12 |
| Capabilities | 123 |
| Agents | 19 (9 with capabilities the router can pick, 10 with instructions only) |
| Skills | 25 |
| Rules | 29 (6 always-scoped, 19 path-scoped, 4 capability-scoped) |
| Workflows | 9 |
| Profiles | 3 |
| Tools | 16 MCP servers (opt-in) + 1 other |
| Policies | 2 (15 rules) |
| Adapters | claude-code, codex |
<!-- catalog-summary:end -->

## Trạng thái và giới hạn đã biết

Những gì đã kiểm chứng, và những gì chưa:

- **Template** được kiểm trên CI: mỗi template được tạo theo đúng cách `create --yes` làm, cài phụ
  thuộc, typecheck và build (nếu có bước build), trên Linux, mỗi khi template thay đổi và hằng tuần.
- **Claude Code:** giao kế hoạch, luồng sự kiện, số token và quyền đã được kiểm với CLI đã cài
  (2.1.332). **Codex** (0.172.0) mới kiểm một phần: khởi chạy, lỗi, hết thời gian và huỷ, chưa kiểm
  lượt chạy đã đăng nhập. Codex chỉ chạy trong repo Git hoặc thư mục đã được tin cậy.
- **Chưa có tuyên bố về hiệu quả.** Bộ benchmark so agent có và không có cấu hình này đã dựng và
  review, nhưng chưa chạy trên công cụ thật.
- **Mặc định của gate** theo tài liệu của từng công cụ và được kiểm bằng fixture, không phải trên mọi
  toolchain thật. Kết quả nào gate không đọc được thì ra `NOT_VERIFIED`, không bao giờ báo đạt sai.
- **Cách ly khi chạy** (`run deliver --isolation restricted`) là bản xem trước, mức PARTIAL: cùng tài
  khoản hệ điều hành, không có người dùng riêng. macOS (Seatbelt) mới kiểm trên một phiên bản macOS;
  Linux (bubblewrap) mới kiểm trên hai kernel aarch64 (Ubuntu 24.04, Debian 12) và runner CI x86_64 (Ubuntu 22.04); chưa hỗ trợ Windows
  ([hướng dẫn](docs/guides/runtime-isolation.md)).
- **Rào chắn không phải sandbox.** Policy hook đọc nội dung lệnh và dữ liệu đầu vào của công cụ; nó
  chống sai sót, không chống được chương trình mà agent chạy dưới tài khoản của bạn, và không có tác
  dụng khi host không chạy nó ([mô hình đe doạ](docs/v2/11-runtime-threat-model.md)).
- **Dự án có sẵn** giữ nguyên các quyền allow trong `.claude/settings.json` (kể cả quyền rộng như
  `Bash(rm *)`); `setup` cảnh báo nhưng không xoá cấu hình của bạn.
- `--db mysql` hoặc `sqlite` đổi provider của Prisma; schema của các template chưa được kiểm trên
  các cơ sở dữ liệu đó.

## Tài liệu

- [Tài liệu CLI](docs/guides/cli-reference.md)
- [Engineering foundation](docs/guides/engineering-foundation.md): chuẩn, bản cài đặt mẫu và template kèm bằng chứng
- [Language pack và gate](docs/v2/16-language-packs.md)
- [Regression gate](docs/v2/17-regression-gates.md)
- [Cách ly khi chạy](docs/guides/runtime-isolation.md)
- [Tài liệu thiết kế](docs/v2/README.md): kiến trúc, quyết định, lộ trình và trạng thái
- [Changelog](CHANGELOG.md)

## Phát triển

```bash
npm ci
npm run typecheck
npm run lint              # ESLint có kiểu, không cho cảnh báo nào
npm test                  # test unit, contract, golden, installer, bảo mật và end-to-end
npm run test:coverage     # trượt nếu bất kỳ chỉ số nào dưới 80%
npm run catalog:validate  # in kèm ngữ cảnh luôn nạp của từng profile
npm run docs:summary      # làm mới bảng catalog ở cả hai README
```

CI chạy trên Linux và Windows với Node 20, 22, 24, và trên macOS với Node 20, 24. Muốn đóng góp, xem
[CONTRIBUTING.md](CONTRIBUTING.md): làm trên nhánh `feature/*` hoặc `fix/*` với conventional commit,
thêm test, và giữ `npm test` cùng `npm run catalog:validate` xanh.

## Giấy phép

[MIT](LICENSE)
