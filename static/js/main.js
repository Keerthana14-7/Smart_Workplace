// =========================================================================
// COMMON CLIENT-SIDE UTILITIES & INITIALIZERS
// =========================================================================

document.addEventListener('DOMContentLoaded', () => {
    // 1. Initialize Tabs (for Admin and Employee Panels)
    initTabs('admin-tabs');
    initTabs('employee-tabs');

    // 2. Set Default Date to Today for date inputs
    initDatePickers();
});

/**
 * A reusable tab switching component.
 * Scans buttons in a container, toggles active status, and manages content visibility.
 */
function initTabs(navigationContainerId) {
    const container = document.getElementById(navigationContainerId);
    if (!container) return;

    const tabButtons = container.querySelectorAll('.tab-btn');
    tabButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const targetTabId = btn.getAttribute('data-tab');
            if (!targetTabId) return;

            // Deactivate all buttons in this navigation group
            tabButtons.forEach(b => b.classList.remove('active'));
            // Activate this button
            btn.classList.add('active');

            // Find all content panels that are children of the grandparent (dashboard wrapper)
            // and toggle active status based on ID match
            const wrapper = container.parentElement;
            const contents = wrapper.querySelectorAll('.tab-content');
            
            contents.forEach(panel => {
                if (panel.id === 'tab-' + targetTabId) {
                    panel.classList.add('active');
                } else {
                    panel.classList.remove('active');
                }
            });

            // Dispatch global event so page-specific scripts know a tab change occurred
            const tabEvent = new CustomEvent('workplaceTabChanged', { 
                detail: { tabId: targetTabId } 
            });
            document.dispatchEvent(tabEvent);
        });
    });
}

/**
 * Defaults all date selectors (global date picker and inline booking dates) to today's date.
 */
function initDatePickers() {
    const today = new Date().toISOString().split('T')[0];
    
    // Global Date Selector (Employee View)
    const globalDate = document.getElementById('booking-date-select');
    if (globalDate) {
        globalDate.value = today;
        
        // Dispatch change event to load data initially
        globalDate.dispatchEvent(new Event('change'));
    }

    // Room Booking Form Date Selector (read-only date)
    const roomDate = document.getElementById('room-book-date');
    if (roomDate) {
        roomDate.value = today;
    }
}

/**
 * Standardized Fetch API Helper for Workplace JSON calls.
 * Simplifies boilerplate request headers and parses JSON.
 */
async function apiRequest(url, options = {}) {
    const defaultHeaders = {
        'Content-Type': 'application/json'
    };

    options.headers = {
        ...defaultHeaders,
        ...options.headers
    };

    try {
        const response = await fetch(url, options);
        const data = await response.json();
        
        if (!response.ok) {
            throw new Error(data.error || 'Server error occurred');
        }
        
        return data;
    } catch (err) {
        console.error(`API Error on URL [${url}]:`, err);
        throw err;
    }
}
