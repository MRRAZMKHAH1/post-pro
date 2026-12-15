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
        const chunk1 = '\u0633'.repeat(1000);
        const chunk2 = '\u0633'.repeat(1000);

        console.log('Chunk 1:', chunk1.length);
        console.log('Chunk 2:', chunk2.length);

        const result = await connection.query(
            `SELECT
                LEN(CAST(? AS NVARCHAR(2000))) AS Length1,
                LEN(CAST(? AS NVARCHAR(2000))) AS Length2`,
            [chunk1, chunk2]
        );

        console.log('SQL result:', result[0]);
        console.log('TWO PERSIAN PARAMETERS: SUCCESS');

    } finally {
        await connection.close();
    }
})().catch(error => {
    console.error('TEST FAILED:', error);
    console.error('ODBC ERRORS:', error.odbcErrors || []);
    process.exit(1);
});
