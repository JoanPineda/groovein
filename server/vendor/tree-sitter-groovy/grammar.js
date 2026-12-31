const PREC = {
  DEFAULT: 1,
  PRIORITY: 2,
  ELVIS: 3, // ?:
  OR: 4, // ||
  AND: 5, // &&
  BIN_OR: 6, // |
  BIN_XOR: 7, // ^
  BIN_AND: 8, // &
  COMPARE_EQ: 9, // == != <=> === !== =~ ==~
  COMPARE: 10, // < <= > >= in !in instanceof !instanceof as
  SHIFT: 11, // << >> >>> .. ..< <..< <..
  PLUS: 12, // + -
  STAR: 13, // * / %
  UNARY: 14, // +x -x ++x --x
  POW: 15, // **
  TOP: 16, // new () [] {} . .& .@ ?. * *. *: ~ ! (type) x[y] ++ --
  STATEMENT: 17
}

const IDENTIFIER_REGEX = /[$_a-zA-Z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u00F8\u0100-\uFFFE][$_0-9a-zA-Z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u00F8\u0100-\uFFFE]*/
const TYPE_REGEX =  /[A-Z][$_0-9a-zA-Z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u00F8\u0100-\uFFFE]*/

const list_of = (e) => seq(
  repeat(prec.left(seq(e, ','))),
  seq(e, optional(',')),
)

// Tokens used inside /** */. None of them can run over a closing "*/", and all
// outrank the "//" and "/*" comment tokens, which are extras and would otherwise
// match inside a doc comment.
const DOC_STARS = token(prec(2, /\*+/))
const DOC_END = token(prec(2, /\*+\//))
const DOC_FIRST_LINE = token(prec(3, /[^*@\s]([^*\n.]|\*+[^*\/\n.])*\.?/))
const DOC_TEXT = token(prec(2, /([^*\s@]|\*+[^*\/\s@])([^*\s@]|[^*\s]@|\*+[^*\/\s@])*/))
const DOC_NAME = token(prec(4, /[$_a-zA-Z\u00C0-\uFFFE][$_0-9a-zA-Z\u00C0-\uFFFE]*/))

module.exports = grammar({
  name: 'groovy',

  extras: $ => [/\s/, $.comment, $.groovy_doc],

  word: $ => $.identifier,

  conflicts: $ => [ //TODO: dynamic precedence, heuristics? eg capital letter
    [$._callable_expression, $.juxt_function_call],
    [$._callable_expression, $._juxt_argument_list],
    [$._juxtable_expression, $._juxt_argument_list],
    // "java.util.Map m" (a declaration) against "a.b c" (a call)
    [$._juxtable_expression, $._qualified_type],
    [$.dotted_identifier, $._qualified_type],
    [$._declarator, $.parameter],
    [$._command_call, $._juxtable_expression],
    [$._callable_expression, $.juxt_function_call, $._type],
    [$.juxt_function_call, $._type],
  ],

  // Inlined so that "Type name" stays one shared prefix for declarations,
  // methods and closure parameters: an extra reduction here would force the
  // parser to fork, and that hurts recovery in half-written files.
  inline: $ => [$._declared_type, $._method_head, $._name],

  rules: {
    source_file: $ => seq(
      optional($.shebang),
      repeat(choice($.pipeline, $._statement)),
    ),

    shebang: $ => seq(
      '#!', /[^\n]*/
    ),

    _statement: $ => prec.left(PREC.STATEMENT, seq(
      optional($.label),
      choice(
        $.assertion,
        $.groovy_import,
        $.groovy_package,
        $.assignment,
        $.class_definition,
        $.declaration,
        $.do_while_loop,
        $.for_in_loop,
        $.for_loop,
        $.function_call,
        $.function_declaration,
        $.function_definition,
        $.if_statement,
        $.juxt_function_call,
        // $.pipeline_step_with_block,
        $.return,
        $.switch_statement,
        $.try_statement,
        $.while_loop,
        $.closure,
        alias("break", $.break),
        alias("continue", $.continue),
        $._expression,
        // $.step,
      ),
      optional(';')
    )),

    // labels are rare: when "x = f key: v" could also be "x = f" plus a label,
    // it is a call
    label: $ => prec.dynamic(-1, seq(field('name', $._name), ":")),

    access_op: ($) =>
      choice(
        ...[
          [".&", PREC.TOP],
          [".@", PREC.TOP],
          ["?.", PREC.TOP],
          ["*.", PREC.TOP],
        ].map(([operator, precedence]) =>
          prec.left(precedence, seq($._expression, operator, $._expression))
        ),
        ...[
          ["*", PREC.TOP],
          ["*:", PREC.TOP],
        ].map(([operator, precedence]) =>
          prec.left(precedence, seq(operator, $._expression))
        ),
      ),

    dotted_identifier: $ =>
      prec.left(1, seq(
        choice($._primary_expression, $._type_identifier),
        repeat1(seq(
        '.',
        choice(
          $.identifier,
          $.quoted_identifier,
          $._type_identifier,
          $.parenthesized_expression,
        ))),
      )),

    _import_name: $ => choice(
      $.identifier,
      $._type_identifier,
      seq($._import_name, '.', choice($.identifier, $._type_identifier)),
    ),

    groovy_import: $ => seq(
      repeat($.annotation), // @Grab, @Library
      'import',
      optional($.modifier),
      field('import', alias($._import_name, $.qualified_name)),
      optional(
        choice(
          seq('.', alias(token.immediate('*'), $.wildcard_import)),
          seq('as', field('import_alias', choice($.identifier, $._type_identifier))),
        ),
      )
    ),

    groovy_package: $ => seq(
      repeat($.annotation),
      'package',
      alias($._import_name, $.qualified_name),
    ),

    annotation: $ => prec.right(seq(
      '@',
      alias(token.immediate(IDENTIFIER_REGEX), $.identifier),
      optional($.argument_list),
    )),

    assertion: $ => prec.right(seq(
      'assert',
      $._expression,
      optional(seq(choice(':', ','), $._expression)),
    )),

    assignment: $ => prec(-1, choice( //??? is -1 ok here? (fixes conflict with expression for ++)
      seq(
        choice($._juxtable_expression, $._type_identifier, $.parenthesized_expression),
        choice('=', '**=', '*=', '/=', '%=', '+=', '-=',
          '<<=', '>>=', '>>>=', '&=', '^=', '|=', '?='),
        $._value
      ),
      $.increment_op,
    )),

    increment_op: $ => prec(2, choice(
      prec.left(PREC.UNARY, seq($._primary_expression, "++")),
      prec.left(PREC.UNARY, seq($._primary_expression, "--")),
      prec.right(PREC.UNARY, seq("++", $._primary_expression)),
      prec.right(PREC.UNARY, seq("--", $._primary_expression)),
    )),

    binary_op: ($) =>
      choice(
        ...[
          ["%", PREC.STAR],
          ["*", PREC.STAR],
          ["/", PREC.STAR],
          ["+", PREC.PLUS],
          ["-", PREC.PLUS],
          ["<<", PREC.SHIFT],
          [">>", PREC.SHIFT],
          [">>>", PREC.SHIFT],
          ["..", PREC.SHIFT],
          ["..<", PREC.SHIFT],
          ["<..<", PREC.SHIFT],
          ["<..", PREC.SHIFT],
          ["<", PREC.COMPARE],
          ["<=", PREC.COMPARE],
          [">", PREC.COMPARE],
          [">=", PREC.COMPARE],
          ["in", PREC.COMPARE],
          ["!in", PREC.COMPARE],
          ["instanceof", PREC.COMPARE],
          ["!instanceof", PREC.COMPARE],
          ["==", PREC.COMPARE_EQ],
          ["!=", PREC.COMPARE_EQ],
          ["<=>", PREC.COMPARE_EQ],
          ["===", PREC.COMPARE_EQ],
          ["!==", PREC.COMPARE_EQ],
          ["=~", PREC.COMPARE_EQ],
          ["==~", PREC.COMPARE_EQ],
          ["&", PREC.BIN_AND],
          ["^", PREC.BIN_XOR],
          ["|", PREC.BIN_OR],
          ["&&", PREC.AND],
          ["||", PREC.OR],
          ["?:", PREC.ELVIS],
        ].map(([operator, precedence]) =>
          prec.left(precedence, seq($._expression, operator, $._expression))
        ),
        prec.right(PREC.POW, seq($._expression, "**", $._expression)),
        prec.left(PREC.COMPARE, seq($._expression, "as", $._type)),
      ),

    boolean_literal: $ => choice('true', 'false'),

    // One shared rule, so every definition accepts modifiers in any order.
    _modifiers: $ => repeat1(choice($.access_modifier, $.modifier)),

    // "def" may precede modifiers: "def static x()".
    _declared_type: $ => choice(
      field('type', $._type),
      seq(field('type', 'def'), optional($._modifiers)),
    ),

    // What comes before a method name. Groovy needs a type, "def" or a modifier.
    _method_head: $ => choice(
      seq(optional($._modifiers), $._declared_type),
      $._modifiers,
    ),

    class_definition: $ => seq(
      repeat($.annotation),
      optional($._modifiers),
      choice(
        seq(
          choice('@interface', 'interface', 'class', 'trait'),
          field('name', choice($.identifier, $._type_identifier)),
          optional(field('generics', $.generic_parameters)),
          // an interface may extend several
          optional(seq(
            'extends',
            field('superclass', $._class_name),
            repeat(seq(',', field('superclass', $._class_name))),
          )),
          optional($._implements),
          field('body', alias($._class_body, $.closure)),
        ),
        seq(
          'enum',
          field('name', choice($.identifier, $._type_identifier)),
          optional($._implements),
          field('body', $.enum_body),
        ),
      ),
    ),

    _implements: $ => seq(
      'implements',
      field('interfaces', $._class_name),
      repeat(seq(',', field('interfaces', $._class_name))),
    ),

    // A class named in a position where only a type can appear.
    _class_name: $ => choice(
      $.identifier,
      $._type_identifier,
      alias($._dotted_name, $.dotted_identifier),
      alias($._generic_class_name, $.type_with_generics),
    ),

    _dotted_name: $ => seq(
      choice($.identifier, $._type_identifier),
      repeat1(seq('.', choice($.identifier, $._type_identifier))),
    ),

    _generic_class_name: $ => seq(
      choice($.identifier, $._type_identifier, alias($._dotted_name, $.dotted_identifier)),
      $.generics,
    ),

    // A class body is a "closure" node in the tree, but only here can a
    // constructor appear: elsewhere "Name(x) { }" is a call with a closure.
    _class_body: $ => seq('{', repeat($._class_member), '}'),

    _class_member: $ => choice($.constructor_definition, $._statement),

    // Named after the class, so capitalized.
    constructor_definition: $ => prec(4, seq(
      repeat($.annotation),
      optional($._modifiers),
      field('function', $._type_identifier),
      field('parameters', $.parameter_list),
      optional($._throws),
      field('body', $.closure),
    )),

    _throws: $ => prec.right(seq(
      'throws',
      field('throws', $._class_name),
      repeat(seq(',', field('throws', $._class_name))),
    )),

    // Members either follow the constants or a lone ";" (no constants).
    enum_body: $ => seq(
      '{',
      optional(choice(
        seq(';', repeat($._class_member)),
        seq(list_of($.enum_constant), optional(';'), repeat($._class_member)),
      )),
      '}'
    ),

    enum_constant: $ => prec.right(seq(
      repeat($.annotation),
      field('name', choice($.identifier, $._type_identifier)),
      optional(field('args', $.argument_list)),
    )),

    generic_parameters: $ => seq(
      '<',
      list_of($.generic_param),
      '>'
    ),

    generic_param: $ => seq(
      field('name', $.identifier),
      optional(seq(
        'extends',
        field('superclass', $._type),
      ))
    ),

    closure: $ => seq(
      '{',
      optional(choice('->', seq(alias($._param_list, $.parameter_list), '->'))),
      // repeat(choice($._statement, $._expression)),
      repeat($._statement),
      optional($._expression),
      '}'
    ),

    comment: $ => choice(
      /\/\/[^\n]*/,
      token(/\/\*\*+\//), // "/**/" and banners: not the start of a doc comment
      seq('/*', /[^*]*\*+([^/*][^*]*\*+)*\//), // not sure why comments work better as seq
    ),

    groovy_doc: $ => seq(
      '/**',
      repeat(DOC_STARS),
      optional(seq(
        choice(alias(DOC_FIRST_LINE, $.first_line), $._doc_tagged),
        repeat(choice(DOC_STARS, $._doc_tagged, DOC_TEXT)),
      )),
      DOC_END,
    ),

    _doc_tagged: $ => choice(
      $.groovy_doc_param,
      $.groovy_doc_throws,
      $.groovy_doc_tag,
      $.groovy_doc_at_text,
    ),

    groovy_doc_param: $ => prec.right(seq(
      token(prec(2, '@param')),
      optional(alias(DOC_NAME, $.identifier))
    )),

    groovy_doc_throws: $ => prec.right(seq(
      token(prec(2, '@throws')),
      optional(alias(DOC_NAME, $.identifier))
    )),

    groovy_doc_tag: $ => token(prec(2, /@[a-z]+/)),

    groovy_doc_at_text: $ => token(prec(2, /@[^@\s*]*/)),

    declaration: $ => seq(
      repeat($.annotation),
      choice(
        seq(optional($._modifiers), '_'),
        seq(
          $._method_head,
          $._declarator,
          repeat(seq(',', $._declarator)),
        ),
        // def (a, b) = x
        seq(
          $._method_head,
          '(',
          list_of($._tuple_element),
          ')',
          '=',
          field('value', $._value),
        ),
      ),
    ),

    // same precedence as "parameter": after "{ String a" both stay open until
    // "->" (or its absence) decides
    _declarator: $ => prec.right(-1, seq(
      field('name', $._name),
      optional(seq('=', field('value', $._value))),
    )),

    _tuple_element: $ => seq(
      optional(field('type', choice($._type, 'def'))),
      field('name', $._name),
    ),

    // Where a value is expected, "x = sh script: 'a'" and "x = tool 'node'"
    // are calls too.
    _value: $ => choice(
      $._expression,
      alias($._command_call, $.juxt_function_call),
    ),

    // Newlines mean nothing to this grammar, so a call without parentheses is
    // only accepted here when its first argument cannot start a new statement:
    // "key: value" or a quoted string. "def x = y⏎ echo z" stays two statements.
    // No precedence: "a⏎ b = 1" and "a b: 1" share a prefix, so the parser must
    // hold both until ":" or "=" shows up (see conflicts and "label").
    _command_call: $ => seq(
      field('function', choice($.identifier, $.dotted_identifier)),
      field('args', alias($._command_arguments, $.argument_list)),
    ),

    _command_arguments: $ => prec.right(seq(
      choice(
        alias($._command_map_item, $.map_item),
        alias($._quoted_string, $.string),
      ),
      repeat(seq(',', choice($.map_item, $._expression))),
    )),

    // no "(" or "/" here: those are "f(x)" and a division
    _command_map_item: $ => seq(
      field('key', choice($._name, alias($._quoted_string, $.string))),
      ':',
      field('value', $._expression),
    ),

    parenthesized_expression: ($) =>
      prec(PREC.PRIORITY, choice(
        seq("(",
          choice($._expression, $._immediately_invoked_closure),
          ")"),
      )),

    _expression: $ => prec(1, choice(
      $._primary_expression,
      $.increment_op,
      $.binary_op,
      $.ternary_op,
      $.unary_op,
      $.access_op,
      $.closure,
      alias("null", $.null),
    )),

    _primary_expression: $ => prec.left(1, choice(
      $.number_literal,
      $.boolean_literal,
      $.string,
      $.list,
      $.map,
      $._callable_expression,
    )),

    _callable_expression: $ => choice(
      "this",
      $.function_call,
      $.parenthesized_expression,
      $._juxtable_expression,
      $._type_identifier,
    ),

    _juxtable_expression: $ => choice(
      $.dotted_identifier,
      $.identifier,
      $.index,
    ),

    do_while_loop: $ => seq(
      'do',
      field('body', choice(
        $._statement,
        $.closure
      )),
      'while',
      field('condition', $.parenthesized_expression),
    ),

    for_parameters: $ => seq (
      '(',
      field('initializer', optional(choice(
        $.declaration,
        seq($.assignment, repeat(seq(',', $.assignment))),
      ))),
      ';',
      field('condition', optional($._expression)),
      ';',
      // not _statement: "def a, b" would be ambiguous there
      field('increment', optional(seq(
        $._for_step,
        repeat(seq(',', $._for_step))
      ))),
      ')',
    ),
    _for_step: $ => choice($.assignment, $._expression),

    for_loop: $ => seq(
      'for',
      $.for_parameters,
      field('body', choice(
        $._statement,
        $.closure
      )),
    ),

    for_in_loop: $ => prec(1, seq(
      'for',
      '(',
      optional($._modifiers),
      optional(field('type', choice($._type, 'def'))),
      field('variable', $._name),
      choice('in', ':'),
      field('collection', $._expression),
      ')',
      field('body', choice(
        $._statement,
        $.closure
      )),
    )),

    function_call: $ => prec.left(2, choice( //higher precedence than juxt_function_call
      seq(
        field('function', $._callable_expression),
        field('args', $.argument_list),
      ),
      // "a.each { }": a call whose only argument is the trailing closure
      seq(
        field('function', choice($._juxtable_expression, $._type_identifier)),
        field('args', alias($._trailing_closure, $.argument_list)),
      ),
    )),

    _trailing_closure: $ => prec(2, seq($.closure)),

    __immediately_invoked_closure: $ => prec.left(2,
      seq(field('function', $.closure), field('args', $.argument_list))
    ),
    _immediately_invoked_closure: $ => alias(
      $.__immediately_invoked_closure,
      $.function_call,
    ),

    argument_list: $ => prec.right(1, seq(
      prec.left(seq(
        '(',
        optional(
          // "name = value" is how annotations pass them
          list_of(choice($.map_item, $._expression, $.assignment)),
        ),
        ')'
      )),
      optional($.closure),
    )),

    _param_list: $ => prec(1, list_of($.parameter)),

    parameter_list: $ => prec(1, seq(
      '(',
      optional(list_of(alias($._method_parameter, $.parameter))),
      ')'
    )),

    parameter: $ => prec(-1, seq(
      optional(field('type', choice($._type, 'def'))),
      field('name', $._name),
      optional(seq('=', field('value', $._expression))),
    )),

    // Method parameters also take "final", annotations and varargs; a closure
    // head cannot, or it would be taken for a statement.
    _method_parameter: $ => prec(-1, seq(
      repeat(choice($.annotation, $.modifier)),
      optional(field('type', choice($._type, 'def'))),
      optional('...'),
      field('name', $._name),
      optional(seq('=', field('value', $._expression))),
    )),

    function_declaration: $ => prec(2, seq(
      repeat($.annotation),
      // same head as function_definition: a separate one would make the parser
      // decide before it has seen whether a body follows
      $._method_head,
      field('function', choice($._name, $.quoted_identifier)),
      field('parameters', $.parameter_list),
      optional($._throws),
    )),

    function_definition: $ => prec(3, seq(
      repeat($.annotation),
      $._method_head,
      field('function', choice($._name, $.quoted_identifier)),
      field('parameters', $.parameter_list),
      optional($._throws),
      field('body', $.closure), //TODO: optional return
    )),

    identifier: $ => IDENTIFIER_REGEX,
    // Also matched by "identifier": where both fit, a capitalised word is a type
    // name, as in Groovy's own "Foo bar" heuristic. A rule that takes any name
    // has to list both (_name).
    _type_identifier: $ => alias(token(prec(1, TYPE_REGEX)), $.identifier),
    _name: $ => choice($.identifier, $._type_identifier),
    quoted_identifier: $ => choice(
      $._plain_string,
      $._interpolate_string,
    ),

    // identifier: $ => seq(
    //   choice($._letter, '$', '_'),
    //   repeat(choice($._letter, '[0-9]', '$', '_'))
    // ),

    if_statement: $ => prec.left(seq(
      'if',
      field('condition', $.parenthesized_expression),
      field('body', choice(
        $._statement,
        $.closure,
      )),
      optional(
        seq('else', field('else_body', choice($._statement, $.closure)))
      )
    )),

    index: $ => prec(PREC.TOP, seq(
      $._primary_expression,
      '[',
      $._expression,
      ']',
    )),

    juxt_function_call: $ => choice(
      seq(
        field('function', $._juxtable_expression),
        field('args', alias($._juxt_argument_list, $.argument_list)),
      ),
      // "MY_STEP 'a'": a capitalised step. Only before a string, which rules out
      // a declaration ("Foo bar") but not a quoted method name ('Foo "a b"()'),
      // so both are tried (same precedence as _type, see conflicts).
      prec(2, seq(
        field('function', $._type_identifier),
        field('args', alias($._string_arguments, $.argument_list)),
      )),
    ),

    _string_arguments: $ => prec.right(seq(
      alias($._quoted_string, $.string),
      repeat(seq(',', choice($.map_item, $._expression))),
    )),

    _juxt_argument_list: $ => {
      const juxt_argument = choice(
        $.map_item,
        $.increment_op,
        $.binary_op,
        $.ternary_op,
        $.unary_op,
        $.access_op,
        alias("null", $.null),
        $.number_literal,
        $.boolean_literal,
        $.string,
        $.list,
        $.map,
        "this",
        $.function_call,
        $.dotted_identifier,
        $.identifier,
        $.index,
        $._type_identifier,
      )

      // a closure as the first argument is left to function_call
      return prec.left(2,
        seq(juxt_argument, repeat(seq(',', choice(juxt_argument, $.closure))))
      )
    },

    list: $ => prec(1, seq(
      '[',
      repeat(prec.left(seq($._expression, ','))),
      optional(seq($._expression, optional(','))),
      ']'
    )),


    map_item: $ => seq(
      field('key', choice(
        $.identifier,
        $._type_identifier,
        $.number_literal,
        $.string,
        $.parenthesized_expression,
      )),
      ':',
      field('value', $._expression),
    ),

    map: $ => choice(
      seq(
        '[',
        repeat(
          prec.left(seq(
            $.map_item,
            ',',
          ))
        ),
        $.map_item,
        optional(','),
        ']',
      ),
      seq('[', ':', ']'),
    ),

    number_literal: $ => choice(
      /-?[0-9]+(_[0-9]+)*[DFGILdfgil]?/,
      /-?0x[0-9a-fA-F]+(_[0-9a-fA-F]+)*[DFGILdfgil]?/,
      /-?0b[0-1]+(_[0-1]+)*[DFGILdfgil]?/,
      /-?0[0-7]+(_[0-7]+)*[DFGILdfgil]?/,
      /-?[0-9]+(_[0-9]+)*\.[0-9]+(_[0-9]+)*([eE][0-9]+)?[DFGILdfgil]?/,
    ),

    pipeline: $ => seq(
      'pipeline',
      $.closure,
    ),

    // pipeline_step_with_block: $ => seq(
    //   $._primary_expression,
    //   $.closure,
    // ),

    return: $ => prec.right(1, seq('return', optional($._value))), //??????

    string: $ => choice(
      $._plain_string,
      $._interpolate_string,
    ),

    _plain_string: $ => choice(
      seq(
        '\'',
        repeat(choice(
          alias(token.immediate(prec(1, /[^\\'\n]+/)), $.string_content),
          $.escape_sequence,
        )),
        '\'',
      ),
      seq(
        "'''",
        repeat(seq(
          optional(alias(token.immediate(prec(0, /[']{1,2}/)), $.string_internal_quote)),
          choice(
            alias(token.immediate(prec(1, /([^\\']|[']{1,2}[^'\\])+/)), $.string_content),
            seq(
              optional(/[']{1,2}/), // edge case: these wont be in string_content
              $.escape_sequence,
            ),
          ))),
        "'''",
      ),
    ),

    // the strings that can start the arguments of a command call
    _quoted_string: $ => choice($._plain_string, $._gstring),

    _interpolate_string: $ => choice($._gstring, $._slashy_string),

    _gstring: $ => choice(
      seq(
        '"',
        repeat(choice(
          alias(token.immediate(prec(1, /[^$\\"\n]+/)), $.string_content),
          $.escape_sequence,
          $.interpolation,
        )),
        '"',
      ),
      seq(
        '"""',
        repeat(seq(
          // optional(alias(token.immediate(prec(0, /["]{1,2}/)), $.string_internal_quote)),
          choice(
            alias(token.immediate(prec(1, /([^$\\"]|["]{1,2}[^"$\\])+/)), $.string_content),
            seq(
              optional(/["]{1,2}/), // edge case: these wont be in string_content
              $.escape_sequence,
            ),
            seq(
              optional(/["]{1,2}/),
              $.interpolation,
            ),
          ))),
        '"""',
      ),
    ),

    _slashy_string: $ => choice(
      seq( // slashy string, only slashes can be escaped
        '/',
        repeat1(choice(
          alias(token.immediate(prec(1, /[^$\\\/]+/)), $.string_content),
          alias('\\/', $.escape_sequence),
          alias(/\\[^\/]/, $.string_content),
          $.interpolation,
        )),
        // a "$" just before the closing slash is literal: /x$/
        choice('/', seq(alias('$', $.string_content), token.immediate('/'))),
      ),
      seq( // dollar slashy string
        '$/',
        repeat(choice(
          alias(token.immediate(prec(1,
            /([^$\/]|\/[^$]|\$[^\/$a-zA-Z{])+/
          )), $.string_content),
          alias('$/', $.escape_sequence),
          alias('$$', $.escape_sequence),
          // alias(//, $.string_content),
          $.interpolation,
        )),
        '/$',
      ),
    ),

    escape_sequence: _ => token(prec(1, seq(
      '\\',
      choice(
        /[$bfnrst\\'"\n]/,
        /u[0-9a-fA-F]{4}/,
      ),
    ))),


    interpolation: $ => seq(
      '$',
      choice(
        seq(
          '{',
          $._value,
          '}',
        ),
        alias(token.immediate(/[a-zA-Z0-9_]+(\.[a-zA-Z0-9_]+)*/), $.identifier),
      )
    ),

    switch_statement: $ => seq(
      'switch',
      field('value', $.parenthesized_expression),
      field('body', $.switch_block),
    ),

    switch_block: $ => seq(
      '{',
      repeat($.case),
      '}'
    ),

    case: $ => seq(
      choice(
        seq('case', field('value', $._expression), ':'),
        seq('default', ':'),
      ),
      repeat($._statement)
    ),

    ternary_op: $ => prec.right(seq(
      field('condition', $._expression),
      '?',
      field('then', $._expression),
      ':',
      field('else', $._expression),
    )),

    try_statement: $ => prec.left(seq(
      'try',
      field('body', choice(
        $._statement,
        $.closure,
      )),
      repeat($._catch_clause),
      optional(
        seq(
          'finally',
          field('finally_body', $.closure),
        )
      )
    )),

    _catch_clause: $ => seq(
      'catch',
      '(',
      field('catch_exception', choice(
        $.declaration,
        $.identifier,
        alias($._multi_catch, $.declaration),
      )),
      ')',
      field('catch_body', $.closure),
    ),

    _multi_catch: $ => seq(
      optional($._modifiers),
      field('type', $._type),
      repeat1(seq('|', field('type', $._type))),
      field('name', $._name),
    ),

    builtintype: $ => choice(
      'int',
      'boolean',
      'char',
      'short',
      'int',
      'long',
      'float',
      'double',
      'void',
    ),

    _type: $ => prec(2, choice(
      $.builtintype,
      $.array_type, //TODO: int[5]?
      $.type_with_generics,
      $._type_identifier,
      alias($._qualified_type, $.dotted_identifier),
    )),

    // "java.util.Map": any segments ending in a class name, so that
    // "steps.echo msg" stays a call.
    _qualified_type: $ => seq(
      $._name,
      repeat(seq('.', $._name)),
      '.',
      $._type_identifier,
    ),

    array_type: $ => seq($._type, '[]'),

    access_modifier: $ => choice(
      'public',
      'protected',
      'private'
    ),

    modifier: $ => choice(
      'static',
      'final',
      'synchronized',
      'abstract',
      'transient',
      'volatile',
      'native',
    ),

    // above comparisons, so that "x as List<String>" is not "(x as List) < ..."
    type_with_generics: $ => prec(PREC.TOP, seq($._type, $.generics)),

    generics: $ => seq('<', optional(list_of(choice($._type_argument, $._wildcard))), '>'),

    // Like _type, but a qualified name is one token here: building it from any
    // identifier made a half-written "List<" swallow the lines after it.
    _type_argument: $ => choice(
      $.builtintype,
      $._type_identifier,
      alias($._qualified_token, $.dotted_identifier),
      alias($._argument_array, $.array_type),
      alias($._argument_with_generics, $.type_with_generics),
    ),
    _qualified_token: $ => token(prec(2, /([$_a-zA-Z][$_0-9a-zA-Z]*\.)+[A-Z][$_0-9a-zA-Z]*/)),
    _argument_array: $ => seq($._type_argument, '[]'),
    _argument_with_generics: $ => prec(PREC.TOP, seq($._type_argument, $.generics)),

    _wildcard: $ => seq('?', optional(seq(choice('extends', 'super'), $._type_argument))),

    // "new ArrayList<String>()", "new HashMap<>()"
    _generic_new: $ => seq(
      field('function', alias($._new_generic_type, $.type_with_generics)),
      field('args', $.argument_list),
    ),

    _new_generic_type: $ => prec(PREC.TOP, seq($._type_identifier, $.generics)),

    unary_op: $ =>
      choice(
        prec.left(PREC.TOP, seq("new", alias($._generic_new, $.function_call))),
        ...[
          ["+", PREC.UNARY],
          ["-", PREC.UNARY],
          ["~", PREC.TOP],
          ["!", PREC.TOP],
          ["new", PREC.TOP],
        ].map(([operator, precedence]) =>
          prec.left(precedence, seq(operator, $._expression))
        ),
      ),

    while_loop: $ => seq(
      'while',
      field('condition', $.parenthesized_expression),
      field('body', choice(
        $._statement,
        $.closure
      )),
    ),
  }
});

// TODO
// closures cleanup
// highlight jenkins words
