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
        await connection.query(`
            IF OBJECT_ID(N'dbo.sessions', N'U') IS NULL
            BEGIN
                CREATE TABLE dbo.sessions (
                    sid NVARCHAR(255) NOT NULL PRIMARY KEY,
                    session NVARCHAR(MAX) NOT NULL,
                    expires DATETIME NOT NULL
                );
            END;
        `);

        console.log('Sessions table created or already exists.');
    } finally {
        await connection.close();
    }
})().catch(error => {
    console.error(error);
    process.exit(1);
});
