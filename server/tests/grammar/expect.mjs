// Expected structure, written by reading the sources by hand. A tree can be free
// of errors and still be wrong, so run.mjs compares these too.

// sample id (valid.txt, large.txt) -> outline (see outline() in lib.mjs)
export const OUTLINES = {
  D17: ['pipeline 1-4', 'fn def helper(String name) 6-8'],
  D18: ['fn def helper(String name) 1-3', 'pipeline 5-8'],
  D19: ['fn def call(Map cfg=[:]) 1-6'],
  V01: ['fn def call(Map args=[:]) 1-3'],
  V02: ['fn def call(String a, int b=2) 1-3'],
  V03: ['fn void call(String msg) 1-3'],
  V04: ['fn String version(String base) 1-3', 'fn boolean isMain() 4-6'],
  V05: ['fn List<String> names(Map<String, Object> m) 1-3'],
  V06: ['fn def call(name, count=1) 1-3'],
  V07: ['fn def call(Closure body) 1-5'],
  V08: ['fn def call(body) 1-6'],
  V10: ['fn def hello() 1-3'],
  V11: ['fn def parse(String text) 1-4'],
  V13: ['fn String slug(String s) 1-1', 'fn int twice(int x) 2-2'],
  V14: ['fn def call(String env, boolean dry=false) 10-12'],
  V15: ['fn def call(String names) 1-3'],
  V16: ["fn def call(String name, Map opts=[retries: 3, tags: ['a', 'b']]) 1-6"],
  C01: ['class Utils 7-9', '  field String name'],
  C02: ['class Utils implements Serializable 1-3', '  field def steps'],
  C03: ['class Child extends Base 1-3', '  field int x'],
  C04: ['class Child extends Base implements Serializable, Runnable 1-3', '  fn void run() 2-2'],
  C05: ['class Utils 1-6', '  field def steps', '  ctor Utils(steps) 3-5'],
  C06: ['class Git 1-9', '  field Script script', "  ctor Git(Script script, String url='x') 3-5", '  fn String head() 6-8'],
  C07: ['class K 1-5', '  field int MAX', '  field String PREFIX', '  fn String tag(String x) 4-4'],
  C08: ['class Box 1-6', '  field T value', '  field List<T> all', '  field Map<String, List<Integer>> index', '  fn T get() 5-5'],
  C09: ['enum Color 1-1', '  const RED', '  const GREEN', '  const BLUE'],
  C10: ['enum Env 1-5', '  const DEV', '  const PROD', '  field String id', '  ctor Env(String id) 4-4'],
  C11: ['trait Loud 1-3', '  fn String shout(String s) 2-2'],
  C12: ['interface Notifier 1-4', '  decl void send(String msg) 2-2', '  decl String name() 3-3'],
  C13: ['class A 1-6', '  class B 3-5', '    field int z'],
  C14: ['class A 1-5', '  fn def main(args) 2-2', '  fn String toString() 3-4'],
  C15: ['class A 1-5', '  fn void run() 2-4'],
  C16: [
    'class Cfg implements Serializable 1-6',
    '  field String name',
    '  field List<String> tags',
    '  field def onDone',
    '  field boolean dry',
  ],
  C17: ['class B extends A 1-6', '  ctor B(String n) 2-5'],
  R01: ['pipeline 9-81'],
  R02: [
    'fn def call(Map args=[:]) 12-24',
    'fn String describe(String name, int width=80) 26-32',
    'fn List<String> parse(String text) 34-38',
  ],
  R03: [
    'class Kube implements Serializable 9-47',
    '  field long serialVersionUID',
    '  field Script steps',
    '  field String namespace',
    "  ctor Kube(Script steps, String namespace='default') 14-17",
    '  fn void apply(String name, String tag) 19-21',
    '  fn List<Map> pods(String name) 23-26',
    '  fn List<Map> parsePods(String json) 28-32',
    '  fn boolean waitReady(String name, int seconds=60) 34-46',
  ],
}

// [code, shape] with ⏎ for a newline (see shape() in lib.mjs)
export const SHAPES = [
  // commands without parentheses used as values
  ["def x = sh script: 'a', returnStdout: true", "declaration(name:x value:juxt_function_call(function:sh args:argument_list(map_item(key:script value:'a') map_item(key:returnStdout value:true))))"],
  ["def x = tool 'node'⏎def y = 1", "declaration(name:x value:juxt_function_call(function:tool args:argument_list('node'))) ; declaration(name:y value:1)"],
  ["return sh 'a'", "return(juxt_function_call(function:sh args:argument_list('a')))"],
  ["return sh(script: 'a')", "return(function_call(function:sh args:argument_list(map_item(key:script value:'a'))))"],
  // the next line is not an argument of the value
  ['def x = y⏎echo z', 'declaration(name:x value:y) ; juxt_function_call(function:echo args:argument_list(z))'],
  ['x = a.B⏎c = 1', 'assignment(x dotted_identifier(a B)) ; assignment(c 1)'],
  ['def x = a / b', 'declaration(name:x value:binary_op(a b))'],
  // closures
  ["a.collect { it }.join(',')", "function_call(function:dotted_identifier(function_call(function:dotted_identifier(a collect) args:argument_list(closure(it))) join) args:argument_list(','))"],
  ["node('x') { sh 'y' }", "function_call(function:node args:argument_list('x' closure(juxt_function_call(function:sh args:argument_list('y')))))"],
  ['def c = { String a, int b = 2 -> a }', 'declaration(name:c value:closure(parameter_list(parameter(type:String name:a) parameter(type:int name:b value:2)) a))'],
  // declarations
  ['def (a, b) = x', 'declaration(name:a name:b value:x)'],
  ['String a, b', 'declaration(type:String name:a name:b)'],
  ["@Field static final String R = 'r'", "declaration(annotation(Field) static final type:String name:R value:'r')"],
  ['java.util.Map m', 'declaration(type:dotted_identifier(java util Map) name:m)'],
  ['steps.echo msg', 'juxt_function_call(function:dotted_identifier(steps echo) args:argument_list(msg))'],
  ['echo env.VERSION⏎sh cmd', 'juxt_function_call(function:echo args:argument_list(dotted_identifier(env VERSION))) ; juxt_function_call(function:sh args:argument_list(cmd))'],
  // parameters and constructors
  ['def f(final String a, String... b) { }', 'function_definition(function:f parameters:parameter_list(parameter(final type:String name:a) parameter(type:String name:b)) body:closure())'],
  ['class A { A(java.util.Map m) { } }', 'class_definition(name:A body:closure(constructor_definition(function:A parameters:parameter_list(parameter(type:dotted_identifier(java util Map) name:m)) body:closure())))'],
  // types in expressions
  ['x = y as List<String>', 'assignment(x binary_op(y type_with_generics(List generics(String))))'],
  ['x = new HashMap<>()', 'assignment(x unary_op(function_call(function:type_with_generics(HashMap generics()) args:argument_list())))'],
  // a qualified type argument is a single token: dotted_identifier without children
  ['List<java.util.Map> x', 'declaration(type:type_with_generics(List generics(dotted_identifier())) name:x)'],
  // capitalised steps are calls, "Foo bar" stays a declaration
  ["MY_STEP 'a'", "juxt_function_call(function:MY_STEP args:argument_list('a'))"],
  ['Foo bar', 'declaration(type:Foo name:bar)'],
  ['String "my name"() { }', 'function_definition(type:String function:"my name" parameters:parameter_list() body:closure())'],
  // statements
  ['for (String s : names) { c() }', 'for_in_loop(type:String variable:s collection:names body:closure(function_call(function:c args:argument_list())))'],
  ['try { a() } catch (IOException | RuntimeException e) { } catch (e) { } finally { }', 'try_statement(body:closure(function_call(function:a args:argument_list())) catch_exception:declaration(type:IOException type:RuntimeException name:e) catch_body:closure() catch_exception:e catch_body:closure() finally_body:closure())'],
  ["assert a : 'b'", "assertion(a 'b')"],
  ['x = a ==~ /^v\\d+$/', 'assignment(x binary_op(a /^v\\d+$/))'],
  ["@Grab('a')⏎import a.B", "groovy_import(annotation(Grab argument_list('a')) import:a.B)"],
  ["pipeline { agent any }⏎echo 'x'", "pipeline(closure(juxt_function_call(function:agent args:argument_list(any)))) ; juxt_function_call(function:echo args:argument_list('x'))"],
]

// file under tests/acme -> outline
export const ACME = {
  'Jenkinsfile': ['pipeline 3-32'],
  'ci/release.jenkinsfile': [],
  'vars/deployApp.groovy': [
    'fn def call(Map args=[:]) 11-28',
    "fn def rollback(String name, String environment='dev') 30-32",
  ],
  'vars/log.groovy': [
    'fn def info(String message) 4-6',
    'fn def warn(String message) 8-10',
    'fn def fail(String message, int code=1) 12-14',
  ],
  'vars/notifyTeam.groovy': [
    "fn def call(String channel='#ci', Closure body=null) 1-13",
    'fn def success(Map args) 15-17',
    'fn def failure(String channel, String reason) 19-21',
  ],
  'vars/buildImage.groovy': ['fn def call(Closure body) 7-14'],
  'src/org/acme/ci/Docker.groovy': [
    'class Docker implements Serializable 3-20',
    '  field def steps',
    '  field String registry',
    '  ctor Docker(def steps) 7-9',
    "  fn void build(String image, String context='.') 11-13",
    '  fn void push(String image) 15-19',
  ],
  'src/org/acme/ci/Version.groovy': [
    'class Version implements Serializable 4-37',
    '  field int major',
    '  field int minor',
    '  field int patch',
    '  ctor Version(int major, int minor, int patch) 9-13',
    '  fn Version parse(String text) 15-18',
    '  fn Version bump(Level level) 20-29',
    '  fn String toString() 31-34',
    '  enum Level 36-36',
    '    const MAJOR',
    '    const MINOR',
    '    const PATCH',
  ],
}
