
const { connectDB } = require('./config/database');

const decoder = new TextDecoder('windows-1252');

// ساخت جدول تبدیل کاراکترها به بایت
const reverseMap = new Map();

for (let i = 0; i < 256; i++) {
    const char = decoder.decode(new Uint8Array([i]));
    reverseMap.set(char, i);
}

// تبدیل متن خراب به فارسی
function repairText(value) {
    if (typeof value !== 'string') return value;

    // متن سالم را تغییر نده
    if (!/[ØÙ]/.test(value)) return value;

    const bytes = [];

    for (const char of value) {
        if (!reverseMap.has(char)) {
            console.log('کاراکتر ناشناخته:', char);
            return value;
        }

        bytes.push(reverseMap.get(char));
    }

    try {
        const repaired = Buffer.from(bytes).toString('utf8');

        // فقط نتیجه معتبر را برگردان
        if (repaired.includes('\uFFFD')) return value;

        return repaired;
    } catch {
        return value;
    }
}

async function previewRepair() {
    let connection;

    try {
        connection = await connectDB();

        console.log('\n========== SHIPMENTS ==========');

        const shipments = await connection.query(`
            SELECT
                ShipmentID,
                TrackingCode,
                Status,
                OriginAddress,
                DestinationAddress
            FROM Shipments
            ORDER BY ShipmentID DESC
        `);

        for (const row of shipments) {
            console.log('\nشناسه:', row.ShipmentID);

            console.log('وضعیت قبلی:', row.Status);
            console.log('وضعیت اصلاح‌شده:', repairText(row.Status));

            console.log('مبدأ قبلی:', row.OriginAddress);
            console.log('مبدأ اصلاح‌شده:', repairText(row.OriginAddress));

            console.log('مقصد قبلی:', row.DestinationAddress);
            console.log('مقصد اصلاح‌شده:', repairText(row.DestinationAddress));
        }

        console.log('\n========== SHIPMENT HISTORY ==========');

        const history = await connection.query(`
            SELECT
                HistoryID,
                Status,
                Description
            FROM ShipmentHistory
            ORDER BY HistoryID DESC
        `);

        for (const row of history) {
            console.log('\nشناسه تاریخچه:', row.HistoryID);

            console.log('وضعیت قبلی:', row.Status);
            console.log('وضعیت اصلاح‌شده:', repairText(row.Status));

            console.log('توضیحات قبلی:', row.Description);
            console.log('توضیحات اصلاح‌شده:', repairText(row.Description));
        }

        console.log('\n========== PREVIEW FINISHED ==========');
        console.log('هیچ اطلاعاتی در دیتابیس تغییر نکرده است.');

    } catch (error) {
        console.error('Error:', error.message);

    } finally {
        if (connection) {
            await connection.close();
        }
    }
}

previewRepair();
