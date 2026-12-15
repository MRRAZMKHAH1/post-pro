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
                COLUMN_NAME,
                DATA_TYPE,
                CHARACTER_MAXIMUM_LENGTH,
                IS_NULLABLE
            FROM INFORMATION_SCHEMA.COLUMNS
            WHERE TABLE_SCHEMA = 'dbo'
              AND TABLE_NAME = 'sessions'
            ORDER BY ORDINAL_POSITION;

            SELECT
                COLUMN_NAME
            FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
            WHERE TABLE_SCHEMA = 'dbo'
              AND TABLE_NAME = 'sessions'
            ORDER BY ORDINAL_POSITION;
        `);

        console.log('SESSION TABLE STRUCTURE:');
        console.dir(result, { depth: 5 });

    } finally {
        await connection.close();
        console.log('DATABASE CONNECTION CLOSED');
    }
})();
