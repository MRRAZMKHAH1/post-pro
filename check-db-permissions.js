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
                SYSTEM_USER AS LoginName,
                USER_NAME() AS DatabaseUser,
                IS_ROLEMEMBER('db_owner') AS IsDbOwner,
                HAS_PERMS_BY_NAME(
                    DB_NAME(),
                    'DATABASE',
                    'CREATE TABLE'
                ) AS CanCreateTable
        `);

        console.log(result);
    } finally {
        await connection.close();
    }
})().catch(error => {
    console.error(error);
    process.exit(1);
});
