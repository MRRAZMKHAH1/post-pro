
const { connectDB } = require('./config/database');

async function main() {
    let db;

    try {
        db = await connectDB();

        // اصلاح نام کاربر شماره 1
        await db.query(`
            UPDATE Users
            SET FullName = N'رضا کریمی'
            WHERE UserID = 1
        `);

        // اصلاح نام کاربر شماره 2
        await db.query(`
            UPDATE Users
            SET FullName = N'علی احمدی'
            WHERE UserID = 2
        `);

        const users = await db.query(`
            SELECT UserID, Username, FullName
            FROM Users
            ORDER BY UserID
        `);

        console.log('\n========== UPDATED USERS ==========\n');

        for (const user of users) {
            console.log(user.UserID, user.Username, user.FullName);
        }

        console.log('\nUser names updated successfully!');

    } catch (error) {
        console.error('Repair Error:', error.message);
    } finally {
        if (db) await db.close();
    }
}

main();
