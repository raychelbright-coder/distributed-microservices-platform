async function loadTypes() {
    const select = document.getElementById('jokeType');
    try {
        const res = await fetch('/types');
        if (!res.ok) throw new Error('Failed to load types');
        const types = await res.json();

        select.innerHTML = '<option value="">-- Select a type --</option>';
        types.forEach(t => {
            const opt = document.createElement('option');
            opt.value = t.name;
            opt.textContent = t.name.charAt(0).toUpperCase() + t.name.slice(1);
            select.appendChild(opt);
        });
    } catch (err) {
        console.error('Could not load types:', err.message);
    }
}

async function submitJoke() {
    const setup = document.getElementById('setup').value.trim();
    const punchline = document.getElementById('punchline').value.trim();
    const selectedType = document.getElementById('jokeType').value;
    const newType = document.getElementById('newType').value.trim();
    const successMsg = document.getElementById('successMsg');
    const errorMsg = document.getElementById('errorMsg');

    successMsg.classList.add('hidden');
    errorMsg.classList.add('hidden');

    // Validation: all required fields must be filled
    if (!setup || !punchline) {
        errorMsg.textContent = 'Please fill in both the setup and punchline.';
        errorMsg.classList.remove('hidden');
        return;
    }

    // New type takes priority over dropdown selection
    const type = newType || selectedType;
    if (!type) {
        errorMsg.textContent = 'Please select a joke type or enter a new one.';
        errorMsg.classList.remove('hidden');
        return;
    }

    try {
        const res = await fetch('/submit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ setup, punchline, type })
        });

        const data = await res.json();

        if (!res.ok) {
            throw new Error(data.error || 'Submission failed');
        }

        successMsg.textContent = '✅ Joke submitted! It will appear after processing.';
        successMsg.classList.remove('hidden');

        // Clear the form
        document.getElementById('setup').value = '';
        document.getElementById('punchline').value = '';
        document.getElementById('jokeType').value = '';
        document.getElementById('newType').value = '';

    } catch (err) {
        errorMsg.textContent = err.message;
        errorMsg.classList.remove('hidden');
    }
}

window.onload = loadTypes;
