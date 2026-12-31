-- Prueba con un Neovim de verdad y el binario compilado. Se corre desde server/:
--   nvim --headless --clean -l ../editors/nvim/test.lua

local here = vim.fn.fnamemodify(debug.getinfo(1, 'S').source:sub(2), ':p:h')

local function check(ok, what)
  if not ok then
    io.stderr:write('FALLO: ' .. what .. '\n')
    os.exit(1)
  end
  print('ok: ' .. what)
end

vim.g.groovein_cmd = { vim.fn.fnamemodify('build/groovein', ':p') }
dofile(here .. '/groovein.lua')
vim.cmd('filetype plugin indent on')

local dir = vim.fn.tempname()
vim.fn.mkdir(dir .. '/vars', 'p')
vim.fn.writefile({ 'pipeline {', '  agent any' }, dir .. '/Jenkinsfile')
vim.cmd('edit ' .. vim.fn.fnameescape(dir .. '/Jenkinsfile'))

check(vim.bo.filetype == 'groovy', 'Jenkinsfile se reconoce como groovy')

local function marks()
  return vim.diagnostic.get(0)
end

check(vim.wait(10000, function() return #marks() == 1 end), 'al abrir marca la llave sin cerrar')
check(marks()[1].lnum == 0 and marks()[1].message:find('sin cerrar') ~= nil, 'en la línea y con el mensaje esperado')

local clients = vim.lsp.get_active_clients({ bufnr = 0 })
check(#clients == 1 and clients[1].name == 'groovein', 'el servidor queda conectado')
check(vim.fn.resolve(clients[1].config.root_dir) == vim.fn.resolve(dir), 'la raíz es la carpeta con vars/')

vim.api.nvim_buf_set_lines(0, -1, -1, false, { '}' })
check(vim.wait(10000, function() return #marks() == 0 end), 'al cerrar la llave la marca desaparece')

-- Completar, con un vars/ escrito después de abrir el archivo.
vim.fn.writefile({ 'def info(String message) {', '}', 'def warn(String message) {', '}' }, dir .. '/vars/log.groovy')
vim.api.nvim_buf_set_lines(0, 0, -1, false, { 'node {', '  log.', '}' })

local function labels(line, character)
  local params = {
    textDocument = { uri = vim.uri_from_bufnr(0) },
    position = { line = line, character = character },
  }
  local answers = vim.lsp.buf_request_sync(0, 'textDocument/completion', params, 10000)
  local found = {}
  for _, answer in pairs(answers or {}) do
    for _, item in ipairs(answer.result or {}) do
      found[#found + 1] = item.label
    end
  end
  return table.concat(found, ',')
end

local got = labels(1, 6)
check(got == 'info,warn', 'tras "log." salen sus funciones (' .. got .. ')')

-- Ir a la definición.
vim.api.nvim_buf_set_lines(0, 0, -1, false, { 'node {', "  log.info 'hola'", '}' })
vim.cmd('write')
local answers = vim.lsp.buf_request_sync(0, 'textDocument/definition', {
  textDocument = { uri = vim.uri_from_bufnr(0) },
  position = { line = 1, character = 7 },
}, 10000)
local target = ''
for _, answer in pairs(answers or {}) do
  for _, location in ipairs(answer.result or {}) do
    target = vim.uri_to_fname(location.uri):sub(-15) .. ':' .. location.range.start.line
  end
end
check(target == 'vars/log.groovy:0', 'la definición de "log.info" está en vars/log.groovy (' .. target .. ')')

-- Renombrar el archivo de vars, con lo que Neovim anuncia de verdad y aplicando él el cambio.
vim.api.nvim_win_set_cursor(0, { 2, 2 })
vim.lsp.buf.rename('logger')
check(vim.wait(10000, function() return vim.fn.filereadable(dir .. '/vars/logger.groovy') == 1 end), 'al renombrar "log" el archivo pasa a vars/logger.groovy')
check(vim.fn.filereadable(dir .. '/vars/log.groovy') == 0, 'y el anterior ya no está')
check(vim.api.nvim_buf_get_lines(0, 1, 2, false)[1] == "  logger.info 'hola'", 'el Jenkinsfile usa el nombre nuevo')

vim.fn.delete(dir, 'rf')
os.exit(0)
