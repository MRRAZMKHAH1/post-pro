
const { connectDB } = require('./config/database');

async function testDatabase() {
    let connection;

    try {
        connection = await connectDB();

        const result = await connection.query(`
            SELECT
                TrackingCode,
                Status,
                Weight,
                ShippingCost
            FROM Shipments
        `);

        console.log('\nShipment Records:');
        console.table(result);

    } catch (error) {
        console.error('Test Failed:', error.message);
        process.exitCode = 1;

    } finally {
        if (connection) {
            await connection.close();
        }
    }
}

testDatabase();
