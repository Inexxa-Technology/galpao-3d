import 'dotenv/config';

export const config = {
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  server: process.env.DB_SERVER,
  client_id: process.env.CLIENT_ID,
  client_secret: process.env.CLIENT_SECRET,
  token_url: process.env.TOKEN_URL,
  service_key: process.env.SERVICE_KEY, 
  service_secret: process.env.SERVICE_SECRET,
  api_url: process.env.API_URL, 
  options: {
    encrypt: process.env.DB_ENCRIPT === 'true', 
    trustServerCertificate: process.env.DB_TRUST_SERVER_CERTIFICATE === 'true',
  },
};