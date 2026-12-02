import 'dotenv/config';

export const config = {
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  server: process.env.DB_SERVER,
  options: {
    encrypt: process.env.DB_ENCRIPT === 'true', 
    trustServerCertificate: process.env.DB_TRUST_SERVER_CERTIFICATE === 'true',
  },
};

///esse codigo vai pegar as variaveis do env e processar.
///o dotvenv é acompanhado do process.env  
