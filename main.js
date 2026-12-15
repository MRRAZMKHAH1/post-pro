
const menuToggle = document.getElementById('menuToggle');
const navLinks = document.getElementById('navLinks');

menuToggle.addEventListener('click', () => {
    navLinks.classList.toggle('show');
});

document.querySelectorAll('.nav-links a').forEach(link => {
    link.addEventListener('click', () => {
        navLinks.classList.remove('show');
    });
});

document.getElementById('year').textContent = new Date().getFullYear();

document.getElementById('trackingForm').addEventListener('submit', function(event) {
    event.preventDefault();

    const code = document.getElementById('trackingCode').value.trim();

    if (!code) {
        alert('لطفاً کد رهگیری را وارد کنید.');
        return;
    }

    window.location.href = '/tracking?code=' + encodeURIComponent(code);
});
