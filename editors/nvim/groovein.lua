-- groovein en Neovim (0.9 o más nuevo).
--
-- Instalación: copia este archivo a ~/.config/nvim/plugin/groovein.lua y deja el binario
-- `groovein` en tu PATH (o define vim.g.groovein_cmd = { '/ruta/a/groovein' }).
--
-- Si editas pipelines de un repositorio que no trae la librería, di dónde la tienes:
--   vim.g.groovein_libraries = { '/ruta/a/mi-libreria' }  -- la carpeta que contiene vars/

vim.filetype.add({
  filename = { Jenkinsfile = 'groovy' },
  extension = { jenkinsfile = 'groovy' },
  pattern = { ['.*/Jenkinsfile%..*'] = 'groovy' },
})

-- La raíz de una librería compartida es la carpeta que contiene vars/; si no hay, la del
-- repositorio; si tampoco, la del archivo.
local function root_of(file)
  local start = vim.fs.dirname(file)
  local vars = vim.fs.find('vars', { upward = true, type = 'directory', path = start })[1]
  if vars then
    return vim.fs.dirname(vars)
  end
  local git = vim.fs.find('.git', { upward = true, path = start })[1]
  return git and vim.fs.dirname(git) or start
end

vim.api.nvim_create_autocmd('FileType', {
  pattern = 'groovy',
  group = vim.api.nvim_create_augroup('groovein', { clear = true }),
  callback = function(args)
    local file = vim.api.nvim_buf_get_name(args.buf)
    if file == '' then
      return
    end
    vim.lsp.start({
      name = 'groovein',
      cmd = vim.g.groovein_cmd or { 'groovein' },
      root_dir = root_of(file),
      init_options = vim.g.groovein_libraries
          and { libraryPaths = vim.tbl_map(vim.fn.expand, vim.g.groovein_libraries) }
        or nil,
    })
  end,
})
