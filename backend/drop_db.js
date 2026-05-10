const mysql = require("mysql2/promise");
require("dotenv").config();

async function run() {
  try {
    const conn = await mysql.createConnection({ 
      host: process.env.DB_HOST || "localhost", 
      port: Number(process.env.DB_PORT || 3306), 
      user: process.env.DB_USER || "root", 
      password: process.env.DB_PASSWORD || "" 
    });
    await conn.query("DROP DATABASE IF EXISTS \`" + (process.env.DB_NAME || "SIRHDB") + "\`;");
    await conn.end();
    console.log("Database dropped successfully.");
  } catch(e) {
    console.error("Error dropping db:", e);
  }
}
run();
