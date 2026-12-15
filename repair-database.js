
const { connectDB } = require('./config/database');

const decoder = new TextDecoder('windows-1252');
const reverseMap = new Map();

for (let i = 0; i < 256; i++) {
    reverseMap.set(
        decoder.decode(new Uint8Array([i])),
        i
    );
}

function repairText(value) {
    if (typeof value !== 'string') return value;
    if (!/[ØÙ]/.test(value)) return value;

    const bytes = [];

    for (const char of value) {
        if (!reverseMap.has(char)) return value;
        bytes.push(reverseMap.get(char));
    }

    const repaired = Buffer.from(bytes).toString('utf8');

    if (repaired.includes('\uFFFD')) return value;

    return repaired;
}

// تبدیل متن به رشته امن SQL Unicode
function sqlUnicode(value) {
    if (value === null || value === undefined) {
        return 'NULL';
    }

    return "N'" + String(value).replace(/'/g, "''") + "'";
}

async function repairDatabase() {
    let connection;
    let transactionStarted = false;

    try {
        connection = await connectDB();

        // شروع تراکنش
        await connection.query('BEGIN TRANSACTION');
        transactionStarted = true;

        // تهیه نسخه پشتیبان از ستون‌های متنی
        await connection.query(`
            IF OBJECT_ID(
                N'dbo.Shipments_TextBackup_20261123',
                N'U'
            ) IS NULL
            BEGIN
                SELECT
                    ShipmentID,
                    Status,
                    OriginAddress,
                    DestinationAddress
                INTO dbo.Shipments_TextBackup_20261123
                FROM Shipments;
            END
        `);

        await connection.query(`
            IF OBJECT_ID(
                N'dbo.ShipmentHistory_TextBackup_20261123',
                N'U'
            ) IS NULL
            BEGIN
                SELECT
                    HistoryID,
                    Status,
                    Description
                INTO dbo.ShipmentHistory_TextBackup_20261123
                FROM ShipmentHistory;
            END
        `);

        console.log('Backup created successfully.');

        // اصلاح اطلاعات مرسولات
        const shipments = await connection.query(`
            SELECT
                ShipmentID,
                Status,
                OriginAddress,
                DestinationAddress
            FROM Shipments
        `);

        let shipmentCount = 0;

        for (const row of shipments) {
            const status = repairText(row.Status);
            const origin = repairText(row.OriginAddress);
            const destination = repairText(row.DestinationAddress);

            const changed =
                status !== row.Status ||
                origin !== row.OriginAddress ||
                destination !== row.DestinationAddress;

            if (!changed) continue;

            const sql = `
                UPDATE Shipments
                SET
                    Status = ${sqlUnicode(status)},
                    OriginAddress = ${sqlUnicode(origin)},
                    DestinationAddress = ${sqlUnicode(destination)}
                WHERE ShipmentID = ${Number(row.ShipmentID)}
            `;

            await connection.query(sql);
            shipmentCount++;
        }

        // اصلاح تاریخچه مرسولات
        const histories = await connection.query(`
            SELECT
                HistoryID,
                Status,
                Description
            FROM ShipmentHistory
        `);

        let historyCount = 0;

        for (const row of histories) {
            const status = repairText(row.Status);
            const description = repairText(row.Description);

            if (
                status === row.Status &&
                description === row.Description
            ) {
                continue;
            }

            const sql = `
                UPDATE ShipmentHistory
                SET
                    Status = ${sqlUnicode(status)},
                    Description = ${sqlUnicode(description)}
                WHERE HistoryID = ${Number(row.HistoryID)}
            `;

            await connection.query(sql);
            historyCount++;
        }

        // ثبت نهایی تغییرات
        await connection.query('COMMIT TRANSACTION');
        transactionStarted = false;

        console.log('\n================================');
        console.log('DATABASE REPAIR SUCCESSFUL');
        console.log('================================');
        console.log('اصلاح مرسولات:', shipmentCount);
        console.log('اصلاح تاریخچه:', historyCount);
        console.log('نسخه پشتیبان ایجاد شد.');
        console.log('================================');

    } catch (error) {
        if (connection && transactionStarted) {
            try {
                await connection.query('ROLLBACK TRANSACTION');
                console.log('Changes rolled back.');
            } catch (rollbackError) {
                console.error('Rollback Error:', rollbackError.message);
            }
        }

        console.error('Repair Failed:', error.message);

    } finally {
        if (connection) {
            await connection.close();
        }
    }
}

repairDatabase();
