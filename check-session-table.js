const odbc = require('odbc');

(async () => {
    const connection = await odbc.connect(
        'Driver={ODBC Driver 18 for SQL Server};' +
        'Server=localhost;' +
        'Database=PostOfficeDB;' +
        'Trusted_Connection=Yes;' +
        'TrustServerCertificate=Yes;'
    );

    try {
        const result = await connection.query(`
            SELECT
                TABLE_SCHEMA,
                TABLE_NAME
            FROM INFORMATION_SCHEMA.TABLES
            WHERE TABLE_NAME = 'sessions'
        `);

        console.log(result);
    } finally {
        await connection.close();
    }
})().catch(console.error);
