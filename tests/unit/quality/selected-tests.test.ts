import { describe, expect, it } from 'vitest';
import { changedTestClasses, jvmTool, ofClasses, planChangedTests, withTestClasses } from '../../../src/quality/selected-tests';

describe('jvmTool', () => {
  it('should know Maven and Gradle commands, wrappers included, and nothing chained', () => {
    expect(jvmTool('mvn -q test -Dmaven.test.failure.ignore=true')).toBe('maven');
    expect(jvmTool('./mvnw -q test')).toBe('maven');
    expect(jvmTool('mvnw.cmd test')).toBe('maven');
    expect(jvmTool('./gradlew cleanTest test --continue')).toBe('gradle');
    expect(jvmTool('gradle test')).toBe('gradle');
    expect(jvmTool('gradlew.bat test')).toBe('gradle');
    expect(jvmTool('npm test')).toBeNull();
    expect(jvmTool('cd api && mvn test')).toBeNull();
    expect(jvmTool('mvn test; rm -rf x')).toBeNull();
    expect(jvmTool('mvn test | tee log')).toBeNull();
    expect(jvmTool('mvn test $(extra)')).toBeNull();
  });
});

describe('changedTestClasses', () => {
  it('should take test classes of JVM test source folders, by the usual class names', () => {
    const found = changedTestClasses([
      'src/test/java/com/example/PriceTest.java',
      'service/src/test/kotlin/com/example/OrderTests.kt',
      'src/integrationTest/java/com/example/StoreIT.java',
      'src/test/groovy/com/example/CartSpec.groovy',
      'src/test/java/com/example/TestClock.java',
      'src/test/java/com/example/support/Fixtures.java',
      'src/main/java/com/example/PriceTest.java',
      'src/test/resources/data.sql',
      'web/src/price.test.ts',
    ]);
    expect(found).toEqual({
      classes: ['PriceTest', 'OrderTests', 'StoreIT', 'CartSpec', 'TestClock'],
      files: [
        'src/test/java/com/example/PriceTest.java',
        'service/src/test/kotlin/com/example/OrderTests.kt',
        'src/integrationTest/java/com/example/StoreIT.java',
        'src/test/groovy/com/example/CartSpec.groovy',
        'src/test/java/com/example/TestClock.java',
      ],
      unsafe: [],
    });
  });

  it('should refuse a name that is not a plain class name instead of passing it to a shell', () => {
    const found = changedTestClasses(['src/test/java/a/Bad$(x)Test.java', 'src/test/java/a/Spaced NameTest.java', 'src/test/java/a/GoodTest.java']);
    expect(found.classes).toEqual(['GoodTest']);
    expect(found.unsafe).toEqual(['src/test/java/a/Bad$(x)Test.java', 'src/test/java/a/Spaced NameTest.java']);
  });

  it('should list a class once when the same name changed in two modules', () => {
    expect(changedTestClasses(['a/src/test/java/x/SameTest.java', 'b/src/test/java/y/SameTest.java']).classes).toEqual(['SameTest']);
  });
});

describe('withTestClasses', () => {
  it('should add the selection in the syntax of each tool', () => {
    expect(withTestClasses('mvn -q test', 'maven', ['ATest', 'BTest'])).toBe('mvn -q test -Dtest=ATest,BTest -Dsurefire.failIfNoSpecifiedTests=false -DfailIfNoTests=false');
    expect(withTestClasses('./gradlew cleanTest test --continue', 'gradle', ['ATest', 'BTest'])).toBe('./gradlew cleanTest test --continue --tests ATest --tests BTest');
  });
});

describe('planChangedTests', () => {
  it('should plan the selected command, or say why it cannot', () => {
    expect(planChangedTests('mvn -q test', ['src/test/java/a/PriceTest.java', 'src/main/java/a/Price.java'])).toEqual({
      tool: 'maven',
      classes: ['PriceTest'],
      files: ['src/test/java/a/PriceTest.java'],
      command: 'mvn -q test -Dtest=PriceTest -Dsurefire.failIfNoSpecifiedTests=false -DfailIfNoTests=false',
    });
    const reason = (command: string, changed: string[]) => {
      const plan = planChangedTests(command, changed);
      return 'reason' in plan ? plan.reason : '';
    };
    expect(reason('npm test', ['src/test/java/a/PriceTest.java'])).toContain('a single Maven or Gradle command');
    expect(reason('mvn test', ['src/main/java/a/Price.java'])).toContain('no JVM test class changed');
    expect(reason('mvn test', ['src/test/java/a/Bad;Test.java'])).toContain('not plain class names');
  });
});

describe('ofClasses', () => {
  it('should keep the results of the selected classes only, nested classes included', () => {
    const counts = { pass: 1, fail: 0, skip: 0 };
    const results = { format: 'junit', tests: { 'com.example.PriceTest::rounds': counts, 'com.example.PriceTest$Nested::keeps': counts, 'com.example.OtherTest::x': counts, 'PriceTest::plain': counts } };
    expect(Object.keys(ofClasses(results, ['PriceTest']).tests)).toEqual(['com.example.PriceTest::rounds', 'com.example.PriceTest$Nested::keeps', 'PriceTest::plain']);
  });
});
