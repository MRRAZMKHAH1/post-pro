const odbc = require('odbc');

const connectionString =
    'Driver={ODBC Driver 18 for SQL Server};' +
    'Server=localhost;' +
    'Database=PostOfficeDB;' +
    'Trusted_Connection=Yes;' +
    'TrustServerCertificate=Yes;';

(async () => {
    let pool;

    try {
        console.log('STEP 1: Creating ODBC pool...');

        pool = await odbc.pool({
            connectionString,
            initialSize: 1,
            incrementSize: 1,
            maxSize: 5
        });

        console.log('POOL CREATED SUCCESSFULLY');

        console.log('STEP 2: Getting connection...');
        const connection = await pool.connect();

        console.log('CONNECTION ACQUIRED');

        console.log('STEP 3: Testing SQL Server...');

        const result = await connection.query(
            'SELECT DB_NAME() AS DatabaseName, 1 AS TestResult'
        );

        console.log('DATABASE:', result[0].DatabaseName);
        console.log('TEST RESULT:', result[0].TestResult);

        console.log('STEP 4: Returning connection to pool...');
        await connection.close();

        console.log('CONNECTION RETURNED');

    } catch (error) {
        console.error('POOL TEST FAILED:', error);
        console.error('ODBC ERRORS:', error.odbcErrors || []);

    } finally {
        if (pool) {
            try {
                await pool.close();
                console.log('POOL CLOSED SUCCESSFULLY');
            } catch (error) {
                console.error('POOL CLOSE ERROR:', error.message);
            }
        }
    }
})();
