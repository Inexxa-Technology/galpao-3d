import sql from 'mssql';
// importa a biblioteca do mssql para conseguir acessar o node > sql 

import { config } from '../config/config.js';
// importa as configurações do arquivo config. 

let poolPromise;
// guarda  a conexão do config. 

export async function getConnection() {

    if (!poolPromise) {
        poolPromise = new sql.ConnectionPool(config)
            .connect()
            .catch(error => {
                poolPromise = null;
                throw error;
            });
    }

    return poolPromise;
}

//em resumo, esse código gera uma conexão entre o node e o sq



