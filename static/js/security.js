// =========================================================================
// SECURITY VISITOR MONITOR CONSOLE HANDLER
// =========================================================================

const activeTbody = document.getElementById('active-visitors-tbody');
const historicalTbody = document.getElementById('historical-visitors-tbody');

document.addEventListener('DOMContentLoaded', () => {
    if (!activeTbody) return;

    // Load initial data
    loadVisitorsConsole();

    // Set refresh action listener
    const refreshBtn = document.getElementById('btn-refresh-visitors');
    if (refreshBtn) {
        refreshBtn.addEventListener('click', () => {
            loadVisitorsConsole();
        });
    }

    // Auto refresh every 30 seconds for live monitoring
    setInterval(loadVisitorsConsole, 30000);
});

/**
 * Loads visitors records lists from backend APIs and separates into active/historical categories.
 */
async function loadVisitorsConsole() {
    if (!activeTbody) return;

    try {
        const list = await apiRequest('/api/visitors/active');
        
        activeTbody.innerHTML = '';
        historicalTbody.innerHTML = '';

        let insideCount = 0;
        let departedCount = 0;

        list.forEach(v => {
            if (v.status === 'Inside') {
                insideCount++;
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td><strong>${v.name}</strong></td>
                    <td>${v.mobile}</td>
                    <td>${v.email}</td>
                    <td>${v.company}</td>
                    <td>${v.purpose}</td>
                    <td>${v.host_name}</td>
                    <td>${v.checkin_time}</td>
                    <td>
                        <button class="btn btn-danger btn-sm btn-block" onclick="checkoutVisitor('${v.id}')">Checkout</button>
                    </td>
                `;
                activeTbody.appendChild(tr);
            } else {
                departedCount++;
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td><strong>${v.name}</strong></td>
                    <td>${v.company}</td>
                    <td>${v.purpose}</td>
                    <td>${v.host_name}</td>
                    <td>${v.checkin_time}</td>
                    <td>${v.checkout_time || '-'}</td>
                    <td><span class="badge badge-danger">${v.status}</span></td>
                `;
                historicalTbody.appendChild(tr);
            }
        });

        // 1. Show empty state warnings if needed
        if (insideCount === 0) {
            activeTbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted">No visitors registered inside the facility.</td></tr>';
        }
        if (departedCount === 0) {
            historicalTbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted">No departed visitor logs archived.</td></tr>';
        }

    } catch (err) {
        console.error('Failed to load visitor tracking lists:', err);
    }
}

/**
 * Triggers a check out API call for the visitor.
 */
window.checkoutVisitor = async function(visitorId) {
    if (confirm('Are you sure you want to register checkout for this visitor? This updates departure timestamp.')) {
        try {
            const data = await apiRequest(`/api/visitors/checkout/${visitorId}`, { method: 'POST' });
            alert(data.message);
            loadVisitorsConsole();
        } catch (err) {
            alert('Checkout action failed: ' + err.message);
        }
    }
};
