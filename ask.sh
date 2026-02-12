#!/bin/bash

# Cargar nvm si no está cargado
export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"

# Activar versión definida en .nvmrc
nvm use > /dev/null

# Ejecutar ask con todos los argumentos
npm run ask -- "$@"
