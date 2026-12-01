import { config } from './config/config.js';

console.log('Servidor:', config.server);
console.log('Database:', config.database);


import { findAuthorById } from './select.js';

const resultado = await findAuthorById(1);

console.table(resultado);
