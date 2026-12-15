
const odbc = require('odbc');

const connectionString =
    'Driver={ODBC Driver 18 for SQL Server};' +
    'Server=localhost;' +
    'Database=PostOfficeDB;' +
    'Trusted_Connection=Yes;' +
    'TrustServerCertificate=Yes;';

async function connectDB() {
    try {
        const connection = await odbc.connect(connectionString);

        console.log('================================');
        console.log('Database Connected Successfully!');
        console.log('Database: PostOfficeDB');
        console.log('================================');

        return connection;

    } catch (error) {
        console.error('Database Connection Failed!');
        console.error(error.message);
        throw error;
    }
}

module.exports = { connectDB };
