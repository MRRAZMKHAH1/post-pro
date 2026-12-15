
const { connectDB } = require('./config/database');

async function checkPersian() {
    let connection;

    try {
        connection = await connectDB();

        console.log('\n========== SHIPMENT DATA ==========');

        const shipments = await connection.query(`
            SELECT TOP 3
                ShipmentID,
                TrackingCode,
                Status,
                OriginAddress,
                DestinationAddress
            FROM Shipments
            ORDER BY ShipmentID DESC
        `);

        shipments.forEach(row => {
            console.log('\nشناسه:', row.ShipmentID);
            console.log('کد رهگیری:', row.TrackingCode);
            console.log('وضعیت:', row.Status);
            console.log('مبدأ:', row.OriginAddress);
            console.log('مقصد:', row.DestinationAddress);
        });

        console.log('\n========== HISTORY DATA ==========');

        const history = await connection.query(`
            SELECT TOP 5
                Status,
                Description
            FROM ShipmentHistory
            ORDER BY HistoryID DESC
        `);

        history.forEach(row => {
            console.log('\nوضعیت:', row.Status);
            console.log('توضیحات:', row.Description);
        });

    } catch (error) {
        console.error('Database Error:', error.message);

    } finally {
        if (connection) {
            await connection.close();
        }
    }
}

checkPersian();
