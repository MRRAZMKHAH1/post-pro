
const { connectDB } = require('./config/database');

// تبدیل متن فارسی خراب‌شده به UTF-8
function fixPersian(text) {
    const cp1252 = {
        0x0152: 0x8C,
        0x201E: 0x84,
        0x2026: 0x85
    };

    const bytes = Array.from(text, char => {
        const code = char.codePointAt(0);
        return code <= 255 ? code : cp1252[code];
    });

    if (bytes.some(byte => byte === undefined)) {
        throw new Error('Unknown character in text');
    }

    return Buffer.from(bytes).toString('utf8');
}

async function main() {
    let db;

    try {
        db = await connectDB();

        const users = await db.query(`
            SELECT UserID, Username, FullName
            FROM Users
            ORDER BY UserID
        `);

        console.log('\n========== USER NAME TEST ==========\n');

        for (const user of users) {
            console.log('User ID:', user.UserID);
            console.log('Username:', user.Username);

            try {
                console.log('Old name:', user.FullName);
                console.log('Converted name:', fixPersian(user.FullName));
            } catch (error) {
                console.log('Conversion error:', error.message);
            }

            console.log('--------------------------------');
        }

    } catch (error) {
        console.error('Error:', error.message);
    } finally {
        if (db) await db.close();
    }
}

main();
