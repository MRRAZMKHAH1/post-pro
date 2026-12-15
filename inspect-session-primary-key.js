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
                tc.CONSTRAINT_NAME,
                kcu.COLUMN_NAME
            FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS AS tc
            INNER JOIN INFORMATION_SCHEMA.KEY_COLUMN_USAGE AS kcu
                ON tc.CONSTRAINT_NAME = kcu.CONSTRAINT_NAME
            WHERE tc.TABLE_SCHEMA = 'dbo'
              AND tc.TABLE_NAME = 'sessions'
              AND tc.CONSTRAINT_TYPE = 'PRIMARY KEY';
        `);

        console.log('PRIMARY KEY:');
        console.dir(result, { depth: 3 });

    } finally {
        await connection.close();
        console.log('CONNECTION CLOSED');
    }
})();
