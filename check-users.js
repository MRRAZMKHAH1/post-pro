
const { connectDB } = require('./config/database');

async function checkUsers() {
    let connection;

    try {
        connection = await connectDB();

        const result = await connection.query(`
            SELECT
                COLUMN_NAME,
                DATA_TYPE,
                CHARACTER_MAXIMUM_LENGTH,
                IS_NULLABLE
            FROM INFORMATION_SCHEMA.COLUMNS
            WHERE TABLE_NAME = 'Users'
            ORDER BY ORDINAL_POSITION
        `);

        console.log('========== USERS TABLE STRUCTURE ==========');

        result.forEach(column => {
            console.log(
                column.COLUMN_NAME,
                '|',
                column.DATA_TYPE,
                '| Length:',
                column.CHARACTER_MAXIMUM_LENGTH,
                '| Nullable:',
                column.IS_NULLABLE
            );
        });

    } catch (error) {
        console.error('Error:', error.message);

    } finally {
        if (connection) await connection.close();
    }
}

checkUsers();
