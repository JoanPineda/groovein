/*
 * Frontera entre Blood y tree-sitter.
 *
 * Este archivo es dueño de todos los objetos de tree-sitter (TSParser, TSTree, TSTreeCursor).
 * Blood solo guarda un puntero opaco (groovein_ctx) y recibe el árbol como un arreglo plano de
 * nodos hechos únicamente de enteros, en preorden: el nodo 0 es la raíz y los descendientes
 * de un nodo van justo después de él.
 */
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#include <tree_sitter/api.h>

/* Definida en vendor/tree-sitter-groovy/src/parser.c. */
const TSLanguage *tree_sitter_groovy(void);

/* Debe coincidir campo por campo con `Node` en ffi.blood. */
typedef struct {
  uint32_t kind;
  uint32_t start_byte;
  uint32_t end_byte;
  uint32_t parent;
  uint32_t first_child;
  uint32_t next_sibling;
  uint32_t field;
  uint32_t flags;
} groovein_node;

_Static_assert(sizeof(groovein_node) == 32, "groovein_node debe coincidir con Node en ffi.blood");

/* "No hay nodo" en parent, first_child y next_sibling. */
#define GROOVEIN_NONE UINT32_MAX

/*
 * Códigos propios, estables: tree-sitter renumera sus símbolos cada vez que se regenera la
 * gramática, así que se traducen por nombre. Deben coincidir con las constantes de ffi.blood.
 */
enum {
  GROOVEIN_KIND_TOKEN = 0, /* nodo anónimo: palabra clave o signo */
  GROOVEIN_KIND_OTHER = 1,
  GROOVEIN_KIND_ERROR = 2,
  GROOVEIN_KIND_SOURCE_FILE = 3,
  GROOVEIN_KIND_FUNCTION_DEFINITION = 4,
  GROOVEIN_KIND_FUNCTION_DECLARATION = 5,
  GROOVEIN_KIND_IDENTIFIER = 6,
  GROOVEIN_KIND_QUOTED_IDENTIFIER = 7
};

enum { GROOVEIN_FIELD_NONE = 0, GROOVEIN_FIELD_OTHER = 1, GROOVEIN_FIELD_FUNCTION = 2 };

enum {
  GROOVEIN_FLAG_NAMED = 1,
  GROOVEIN_FLAG_ERROR = 2,
  GROOVEIN_FLAG_MISSING = 4,
  GROOVEIN_FLAG_EXTRA = 8,
  GROOVEIN_FLAG_HAS_ERROR = 16
};

/* Resultados de groovein_parse. */
enum { GROOVEIN_OK = 0, GROOVEIN_ERR_TOO_LARGE = 1, GROOVEIN_ERR_PARSE = 2, GROOVEIN_ERR_NOMEM = 3 };

typedef struct {
  TSParser *parser;
  uint8_t *kinds; /* TSSymbol -> GROOVEIN_KIND_* */
  uint32_t kind_count;
  uint8_t *fields; /* TSFieldId -> GROOVEIN_FIELD_* */
  uint32_t field_count;
  groovein_node *nodes; /* se reutiliza entre llamadas a groovein_parse */
  size_t len;
  size_t cap;
} groovein_ctx;

static uint8_t groovein_kind_for_name(const char *name) {
  if (strcmp(name, "source_file") == 0) return GROOVEIN_KIND_SOURCE_FILE;
  if (strcmp(name, "function_definition") == 0) return GROOVEIN_KIND_FUNCTION_DEFINITION;
  if (strcmp(name, "function_declaration") == 0) return GROOVEIN_KIND_FUNCTION_DECLARATION;
  if (strcmp(name, "identifier") == 0) return GROOVEIN_KIND_IDENTIFIER;
  if (strcmp(name, "quoted_identifier") == 0) return GROOVEIN_KIND_QUOTED_IDENTIFIER;
  return GROOVEIN_KIND_OTHER;
}

void groovein_free(groovein_ctx *ctx) {
  if (!ctx) return;
  ts_parser_delete(ctx->parser); /* acepta NULL */
  free(ctx->kinds);
  free(ctx->fields);
  free(ctx->nodes);
  free(ctx);
}

/* NULL si no hay memoria o si el runtime no acepta el ABI de la gramática. */
groovein_ctx *groovein_new(void) {
  const TSLanguage *language = tree_sitter_groovy();
  groovein_ctx *ctx = calloc(1, sizeof *ctx);
  if (!ctx) return NULL;

  ctx->parser = ts_parser_new();
  ctx->kind_count = ts_language_symbol_count(language);
  ctx->field_count = ts_language_field_count(language) + 1; /* los ids van de 1 a n */
  ctx->kinds = calloc(ctx->kind_count, sizeof *ctx->kinds);
  ctx->fields = calloc(ctx->field_count, sizeof *ctx->fields);
  if (!ctx->parser || !ctx->kinds || !ctx->fields ||
      !ts_parser_set_language(ctx->parser, language)) {
    groovein_free(ctx);
    return NULL;
  }

  for (uint32_t i = 0; i < ctx->kind_count; i++) {
    const char *name = ts_language_symbol_name(language, (TSSymbol)i);
    ctx->kinds[i] = name ? groovein_kind_for_name(name) : GROOVEIN_KIND_OTHER;
  }
  /* fields[0] queda en GROOVEIN_FIELD_NONE por el calloc. */
  for (uint32_t i = 1; i < ctx->field_count; i++) {
    const char *name = ts_language_field_name_for_id(language, (TSFieldId)i);
    ctx->fields[i] = name && strcmp(name, "function") == 0 ? GROOVEIN_FIELD_FUNCTION : GROOVEIN_FIELD_OTHER;
  }
  return ctx;
}

static uint32_t groovein_kind(const groovein_ctx *ctx, TSNode node) {
  /* El símbolo de ERROR es (TSSymbol)-1, fuera de la tabla. */
  if (ts_node_is_error(node)) return GROOVEIN_KIND_ERROR;
  /* Antes que el nombre: la palabra clave "pipeline" se llama igual que el nodo pipeline. */
  if (!ts_node_is_named(node)) return GROOVEIN_KIND_TOKEN;
  TSSymbol symbol = ts_node_symbol(node);
  return symbol < ctx->kind_count ? ctx->kinds[symbol] : GROOVEIN_KIND_OTHER;
}

static uint32_t groovein_flags(TSNode node) {
  uint32_t flags = 0;
  if (ts_node_is_named(node)) flags |= GROOVEIN_FLAG_NAMED;
  if (ts_node_is_error(node)) flags |= GROOVEIN_FLAG_ERROR;
  if (ts_node_is_missing(node)) flags |= GROOVEIN_FLAG_MISSING;
  if (ts_node_is_extra(node)) flags |= GROOVEIN_FLAG_EXTRA;
  if (ts_node_has_error(node)) flags |= GROOVEIN_FLAG_HAS_ERROR;
  return flags;
}

/* Agrega el nodo actual del cursor. Devuelve 0 si no hay memoria. */
static int groovein_push(groovein_ctx *ctx, const TSTreeCursor *cursor, uint32_t parent) {
  if (ctx->len == ctx->cap) {
    size_t cap = ctx->cap ? ctx->cap * 2 : 256;
    if (cap >= GROOVEIN_NONE) return 0;
    groovein_node *grown = realloc(ctx->nodes, cap * sizeof *grown);
    if (!grown) return 0;
    ctx->nodes = grown;
    ctx->cap = cap;
  }

  TSNode node = ts_tree_cursor_current_node(cursor);
  TSFieldId field = ts_tree_cursor_current_field_id(cursor);
  groovein_node *out = &ctx->nodes[ctx->len++];
  out->kind = groovein_kind(ctx, node);
  out->start_byte = ts_node_start_byte(node);
  out->end_byte = ts_node_end_byte(node);
  out->parent = parent;
  out->first_child = GROOVEIN_NONE;
  out->next_sibling = GROOVEIN_NONE;
  out->field = field < ctx->field_count ? ctx->fields[field] : GROOVEIN_FIELD_OTHER;
  out->flags = groovein_flags(node);
  return 1;
}

/*
 * Recorre el árbol sin recursión (un archivo muy anidado no desborda la pila). Se guardan
 * índices y no punteros porque realloc mueve el arreglo.
 */
static int32_t groovein_flatten(groovein_ctx *ctx, TSTreeCursor *cursor) {
  if (!groovein_push(ctx, cursor, GROOVEIN_NONE)) return GROOVEIN_ERR_NOMEM;
  uint32_t current = 0;
  for (;;) {
    if (ts_tree_cursor_goto_first_child(cursor)) {
      if (!groovein_push(ctx, cursor, current)) return GROOVEIN_ERR_NOMEM;
      ctx->nodes[current].first_child = (uint32_t)(ctx->len - 1);
      current = (uint32_t)(ctx->len - 1);
      continue;
    }
    while (!ts_tree_cursor_goto_next_sibling(cursor)) {
      if (!ts_tree_cursor_goto_parent(cursor)) return GROOVEIN_OK;
      current = ctx->nodes[current].parent;
    }
    if (!groovein_push(ctx, cursor, ctx->nodes[current].parent)) return GROOVEIN_ERR_NOMEM;
    ctx->nodes[current].next_sibling = (uint32_t)(ctx->len - 1);
    current = (uint32_t)(ctx->len - 1);
  }
}

/*
 * Parsea `len` bytes y deja los nodos en el contexto. El árbol de tree-sitter se libera antes
 * de volver. `src` puede ser NULL si `len` es 0.
 */
int32_t groovein_parse(groovein_ctx *ctx, const uint8_t *src, size_t len) {
  ctx->len = 0;
  if (len >= UINT32_MAX) return GROOVEIN_ERR_TOO_LARGE;

  const char *text = len ? (const char *)src : "";
  TSTree *tree = ts_parser_parse_string(ctx->parser, NULL, text, (uint32_t)len);
  if (!tree) return GROOVEIN_ERR_PARSE;

  TSTreeCursor cursor = ts_tree_cursor_new(ts_tree_root_node(tree));
  int32_t result = groovein_flatten(ctx, &cursor);
  ts_tree_cursor_delete(&cursor);
  ts_tree_delete(tree);
  if (result != GROOVEIN_OK) ctx->len = 0;
  return result;
}

size_t groovein_node_count(const groovein_ctx *ctx) { return ctx->len; }

/* Copia como máximo `cap` nodos a `out` y devuelve cuántos copió. */
size_t groovein_copy_nodes(const groovein_ctx *ctx, groovein_node *out, size_t cap) {
  size_t count = ctx->len < cap ? ctx->len : cap;
  if (count) memcpy(out, ctx->nodes, count * sizeof *out);
  return count;
}
