
const { connectDB } = require('./config/database');

async function inspectDatabase() {
    let connection;

    try {
        connection = await connectDB();

        const result = await connection.query(`
            SELECT
                TABLE_NAME,
                COLUMN_NAME,
                DATA_TYPE
            FROM INFORMATION_SCHEMA.COLUMNS
            WHERE TABLE_NAME IN (
                'Shipments',
                'Customers',
                'Branches',
                'Services',
                'ShipmentHistory'
            )
            ORDER BY TABLE_NAME, ORDINAL_POSITION
        `);

        console.table(result);

    } catch (error) {
        console.error('Database Error:', error.message);

    } finally {
        if (connection) {
            await connection.close();
        }
    }
}

inspectDatabase();
