// =========================================================================
// EMPLOYEE INTERACTIVE CANVAS BOOKINGS & SERVICE PANEL
// =========================================================================

// Global states for employee floor map
let employeeSeats = [];
let employeeRooms = [];
let dateBookings = [];
let selectedSeat = null;
let floorMapImage = new Image();
let isImageLoaded = false;

// Global states for employee parking map
let employeeParkingSlots = [];
let selectedParkingSlot = null;
let parkingMapImage = new Image();
let isParkingImageLoaded = false;

// Creating dynamic custom HTML tooltip
const tooltip = document.createElement('div');
tooltip.id = 'canvas-tooltip';
tooltip.style.position = 'absolute';
tooltip.style.background = 'rgba(10, 11, 16, 0.95)';
tooltip.style.border = '1px solid rgba(255, 255, 255, 0.15)';
tooltip.style.color = '#ffffff';
tooltip.style.padding = '8px 12px';
tooltip.style.borderRadius = '6px';
tooltip.style.fontSize = '12px';
tooltip.style.pointerEvents = 'none';
tooltip.style.display = 'none';
tooltip.style.zIndex = '1000';
tooltip.style.boxShadow = '0 5px 15px rgba(0,0,0,0.5)';
document.body.appendChild(tooltip);

document.addEventListener('DOMContentLoaded', () => {
    const datePicker = document.getElementById('booking-date-select');
    if (!datePicker) return;

    // 1. Initial Listeners
    datePicker.addEventListener('change', handleDateChange);

    // Initial load of room configurations (does not depend on date selection)
    loadRoomsCatalog();
    loadMyAssets();

    // 2. Global Tab Switch listener to refresh current context
    document.addEventListener('workplaceTabChanged', (e) => {
        const tabId = e.detail.tabId;
        const selectedDate = datePicker.value;
        
        if (tabId === 'floor-map-view') {
            loadViewerLayout(selectedDate);
        } else if (tabId === 'room-booker') {
            loadRoomBookings(selectedDate);
        } else if (tabId === 'parking-booker') {
            loadParkingViewerLayout(selectedDate);
        } else if (tabId === 'my-assets') {
            loadMyAssets();
        }
    });

    // 3. Canvas Events Hook
    initViewerCanvasEvents();
    initParkingViewerEvents();

    // 4. Room Booking Form Hook
    const roomForm = document.getElementById('employee-book-room-form');
    if (roomForm) {
        roomForm.addEventListener('submit', handleRoomBookingSubmit);
    }

    // Trigger initial data load since DOMContentLoaded already fired main.js initDatePickers
    handleDateChange();
});

// Get selected date helper
function getSelectedBookingDate() {
    return document.getElementById('booking-date-select').value;
}

/**
 * Handles reload actions when booking date picker changes.
 */
function handleDateChange() {
    const selectedDate = getSelectedBookingDate();

    // Sync room booking date field
    const roomDate = document.getElementById('room-book-date');
    if (roomDate) roomDate.value = selectedDate;
    
    // Sync header date prints
    const dateDisplays = document.querySelectorAll('.selected-date-display');
    dateDisplays.forEach(el => el.textContent = selectedDate);

    // Reload active tab data
    const activeTab = document.querySelector('.tab-btn.active');
    if (activeTab) {
        const tabId = activeTab.getAttribute('data-tab');
        if (tabId === 'floor-map-view') {
            loadViewerLayout(selectedDate);
        } else if (tabId === 'room-booker') {
            loadRoomBookings(selectedDate);
        } else if (tabId === 'parking-booker') {
            loadParkingViewerLayout(selectedDate);
        }
    }
    
    // Clear seat and parking selections upon date changing
    clearSeatSelection();
    clearParkingSelection();
}

// =========================================================================
// SECTION A: INTERACTIVE FLOOR MAP CANVAS VIEW
// =========================================================================

const canvas = document.getElementById('floor-viewer-canvas');
const ctx = canvas ? canvas.getContext('2d') : null;

function initViewerCanvasEvents() {
    if (!canvas || !ctx) return;

    canvas.addEventListener('mousemove', handleViewerMouseMove);
    canvas.addEventListener('mouseleave', () => { tooltip.style.display = 'none'; });
    canvas.addEventListener('click', handleViewerMouseClick);

    // Sidebar reservation action buttons
    document.getElementById('btn-book-selected-desk').addEventListener('click', bookSelectedDesk);
    document.getElementById('btn-cancel-selected-desk').addEventListener('click', cancelSelectedDesk);
}

/**
 * Fetch and load layout coordinates and seat bookings for the specific date.
 */
async function loadViewerLayout(dateStr) {
    if (!canvas) return;

    try {
        // Fetch coordinates
        const layout = await apiRequest('/api/layout');
        employeeSeats = layout.seats || [];
        employeeRooms = layout.rooms || [];

        // Fetch bookings for specific date
        dateBookings = await apiRequest(`/api/seats/bookings?date=${dateStr}`);

        const placeholder = document.getElementById('viewer-canvas-placeholder-msg');

        if (layout.has_map && layout.map_url) {
            floorMapImage.onload = () => {
                isImageLoaded = true;
                if (placeholder) placeholder.style.display = 'none';
                
                // Requirement 2: Dynamically resize canvas to uploaded image dimensions
                canvas.width = floorMapImage.width;
                canvas.height = floorMapImage.height;
                
                drawViewer();
            };
            floorMapImage.src = layout.map_url + '?t=' + new Date().getTime();
        } else {
            isImageLoaded = false;
            canvas.width = 800;
            canvas.height = 500;
            if (placeholder) placeholder.style.display = 'block';
            drawViewer();
        }
    } catch (err) {
        console.error('Failed to load employee canvas:', err);
    }
}

/**
 * Draws floor plan elements. Seat colors are mapped to date bookings.
 */
function drawViewer() {
    if (!ctx) return;

    // Clear
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // 1. Background image or grid
    if (isImageLoaded) {
        ctx.drawImage(floorMapImage, 0, 0, canvas.width, canvas.height);
    } else {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
        ctx.lineWidth = 1;
        for (let x = 0; x < canvas.width; x += 30) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, canvas.height);
            ctx.stroke();
        }
        for (let y = 0; y < canvas.height; y += 30) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(canvas.width, y);
            ctx.stroke();
        }
    }

    // 2. Draw Meeting Rooms (static visual boxes on viewer)
    employeeRooms.forEach(room => {
        ctx.fillStyle = 'rgba(99, 102, 241, 0.1)';
        ctx.strokeStyle = 'rgba(99, 102, 241, 0.4)';
        ctx.lineWidth = 1.5;
        
        ctx.fillRect(room.x, room.y, room.width, room.height);
        ctx.strokeRect(room.x, room.y, room.width, room.height);

        ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
        ctx.font = '500 11px Inter';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(room.name, room.x + room.width / 2, room.y + room.height / 2);
    });

    // 3. Draw Seats with date bookings checks
    employeeSeats.forEach(seat => {
        // Match bookings
        const booking = dateBookings.find(b => b.seat_id === seat.id);
        const isSelected = selectedSeat && selectedSeat.id === seat.id;
        
        let color = '#10b981'; // Green available
        if (seat.status === 'reserved') {
            color = '#f59e0b'; // Yellow reserved
        } else if (booking) {
            color = '#ef4444'; // Red booked on date
        }

        ctx.beginPath();
        ctx.arc(seat.x, seat.y, 16, 0, 2 * Math.PI);
        ctx.fillStyle = color;
        ctx.globalAlpha = isSelected ? 0.95 : 0.65;
        ctx.fill();
        ctx.globalAlpha = 1.0;

        ctx.strokeStyle = isSelected ? '#ffffff' : color;
        ctx.lineWidth = isSelected ? 3.5 : 1.5;
        ctx.stroke();

        // Label
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 9px Inter';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(seat.name.replace('Seat ', ''), seat.x, seat.y);
    });
}

/**
 * Handle mouse position coordinate checks and tooltip renders.
 */
function handleViewerMouseMove(e) {
    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    let elementFound = false;

    // 1. Check Seats hover
    for (let i = 0; i < employeeSeats.length; i++) {
        const seat = employeeSeats[i];
        const dist = Math.hypot(mouseX - seat.x, mouseY - seat.y);
        
        if (dist <= 20) {
            // Find bookings
            const booking = dateBookings.find(b => b.seat_id === seat.id);
            
            let statusText = '<span style="color: #10b981;">Available</span>';
            if (seat.status === 'reserved') {
                statusText = '<span style="color: #f59e0b;">Administrative Reserved</span>';
            } else if (booking) {
                const bookerName = booking.username === LOGGED_IN_USER_NAME ? 'You' : booking.username;
                statusText = `<span style="color: #ef4444;">Booked by ${bookerName}</span>`;
            }

            tooltip.innerHTML = `<strong>${seat.name}</strong><br>Status: ${statusText}`;
            tooltip.style.left = (e.pageX + 12) + 'px';
            tooltip.style.top = (e.pageY + 12) + 'px';
            tooltip.style.display = 'block';
            canvas.style.cursor = 'pointer';
            elementFound = true;
            break;
        }
    }

    // 2. Check Rooms hover (if no seat is hovered)
    if (!elementFound) {
        for (let i = 0; i < employeeRooms.length; i++) {
            const room = employeeRooms[i];
            if (mouseX >= room.x && mouseX <= room.x + room.width &&
                mouseY >= room.y && mouseY <= room.y + room.height) {
                
                tooltip.innerHTML = `<strong>${room.name}</strong><br>Capacity: ${room.capacity} Persons`;
                tooltip.style.left = (e.pageX + 12) + 'px';
                tooltip.style.top = (e.pageY + 12) + 'px';
                tooltip.style.display = 'block';
                canvas.style.cursor = 'pointer';
                elementFound = true;
                break;
            }
        }
    }

    if (!elementFound) {
        tooltip.style.display = 'none';
        canvas.style.cursor = 'default';
    }
}

/**
 * Handle seat selection clicks.
 */
function handleViewerMouseClick(e) {
    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    for (let i = 0; i < employeeSeats.length; i++) {
        const seat = employeeSeats[i];
        const dist = Math.hypot(mouseX - seat.x, mouseY - seat.y);
        
        if (dist <= 20) {
            selectedSeat = seat;
            showSeatDetails(seat);
            drawViewer();
            return;
        }
    }

    // Deselect if clicked empty area
    clearSeatSelection();
}

/**
 * Shows information and actions of clicked seat in side panel.
 */
function showSeatDetails(seat) {
    const emptyState = document.getElementById('desk-details-empty');
    const infoPanel = document.getElementById('desk-info-panel');
    
    if (!emptyState) return;

    emptyState.style.display = 'none';
    infoPanel.style.display = 'block';

    document.getElementById('detail-desk-name').textContent = seat.name;
    
    // Check booking status
    const booking = dateBookings.find(b => b.seat_id === seat.id);
    const statusBadge = document.getElementById('detail-desk-status-badge');
    const bookerRow = document.getElementById('detail-desk-booker-row');
    const bookerSpan = document.getElementById('detail-desk-booker');

    const bookBtn = document.getElementById('btn-book-selected-desk');
    const cancelBtn = document.getElementById('btn-cancel-selected-desk');

    // Default reset states
    bookerRow.style.display = 'none';
    bookBtn.style.display = 'none';
    cancelBtn.style.display = 'none';

    if (seat.status === 'reserved') {
        statusBadge.className = 'badge badge-warning';
        statusBadge.textContent = 'Reserved';
    } else if (booking) {
        statusBadge.className = 'badge badge-danger';
        statusBadge.textContent = 'Booked';
        bookerRow.style.display = 'flex';
        bookerSpan.textContent = booking.username === LOGGED_IN_USER_NAME ? 'You' : booking.username;
        
        if (booking.user_id === LOGGED_IN_USER_ID) {
            cancelBtn.style.display = 'block';
        }
    } else {
        statusBadge.className = 'badge badge-success';
        statusBadge.textContent = 'Available';
        bookBtn.style.display = 'block';
    }

    // Requirements 3 & 9: Integrate and display assets dynamically on seat selection
    const assetsList = document.getElementById('detail-desk-assets-list');
    if (assetsList) {
        assetsList.innerHTML = '<span style="color: var(--text-muted);">Loading assets...</span>';
        
        apiRequest(`/api/seats/${seat.id}/assets`)
            .then(assets => {
                if (assets.length === 0) {
                    assetsList.innerHTML = '<span class="text-muted" style="font-weight: normal; font-style: italic;">No assets assigned to this seat.</span>';
                } else {
                    assetsList.innerHTML = assets.map(a => 
                        `<div style="margin-top: 0.35rem; display: flex; align-items: center; gap: 0.5rem;">
                            <span style="color: var(--accent-color);">🔧</span> 
                            <span>${a.model} (${a.type.toUpperCase()})</span>
                            <code style="font-size: 0.7rem; background: rgba(255,255,255,0.06); padding: 1px 4px; border-radius: 3px; color: var(--text-muted);">${a.serial_number}</code>
                         </div>`
                    ).join('');
                }
            })
            .catch(err => {
                assetsList.innerHTML = '<span class="badge badge-danger">Failed to load assets</span>';
            });
    }
}

/**
 * Resets selections.
 */
function clearSeatSelection() {
    selectedSeat = null;
    const emptyState = document.getElementById('desk-details-empty');
    const infoPanel = document.getElementById('desk-info-panel');
    if (emptyState && infoPanel) {
        emptyState.style.display = 'block';
        infoPanel.style.display = 'none';
    }
    drawViewer();
}

/**
 * Reserves selected seat for selected date.
 */
async function bookSelectedDesk() {
    if (!selectedSeat) return;
    const dateStr = getSelectedBookingDate();

    try {
        const data = await apiRequest('/api/seats/book', {
            method: 'POST',
            body: JSON.stringify({ seat_id: selectedSeat.id, booking_date: dateStr })
        });
        alert(data.message);
        
        // Reload layouts to update status
        loadViewerLayout(dateStr);
        clearSeatSelection();
    } catch (err) {
        alert('Booking failed: ' + err.message);
    }
}

/**
 * Cancels user's desk booking.
 */
async function cancelSelectedDesk() {
    if (!selectedSeat) return;
    const dateStr = getSelectedBookingDate();

    if (confirm('Are you sure you want to cancel your seat booking?')) {
        try {
            const data = await apiRequest('/api/seats/cancel', {
                method: 'POST',
                body: JSON.stringify({ seat_id: selectedSeat.id, booking_date: dateStr })
            });
            alert(data.message);
            loadViewerLayout(dateStr);
            clearSeatSelection();
        } catch (err) {
            alert('Cancellation failed: ' + err.message);
        }
    }
}


// =========================================================================
// SECTION B: MEETING ROOM BOOKINGS PANEL
// =========================================================================

const roomBookingsTbody = document.getElementById('room-bookings-tbody');
const roomSelectDropdown = document.getElementById('room-select-input');
const roomGridList = document.getElementById('employee-rooms-list');

/**
 * Pre-loads static meeting room catalog.
 */
async function loadRoomsCatalog() {
    if (!roomSelectDropdown) return;

    try {
        const rooms = await apiRequest('/api/rooms');
        
        // 1. Populate dropdown lists
        roomSelectDropdown.innerHTML = '<option value="">-- Choose Meeting Room --</option>';
        roomGridList.innerHTML = '';

        rooms.forEach(r => {
            // Dropdown option
            const opt = document.createElement('option');
            opt.value = r.id;
            opt.textContent = `${r.name} (Cap: ${r.capacity})`;
            roomSelectDropdown.appendChild(opt);

            // Card item grid lists
            const card = document.createElement('div');
            card.className = 'room-item-card';
            // Requirement 8: Remove map coordinate display for employees
            card.innerHTML = `
                <div>
                    <h4>${r.name}</h4>
                </div>
                <div style="margin-top: 0.85rem; border-top: 1px dashed rgba(255,255,255,0.06); padding-top: 0.5rem; text-align: right;">
                    <span class="badge badge-success">${r.capacity} Seats Capacity</span>
                </div>
            `;
            roomGridList.appendChild(card);
        });

    } catch (err) {
        console.error('Failed to load rooms list:', err);
    }
}

/**
 * Loads reservation logs table list for the selected date.
 */
async function loadRoomBookings(dateStr) {
    if (!roomBookingsTbody) return;

    try {
        const bookings = await apiRequest(`/api/rooms/bookings?date=${dateStr}`);
        roomBookingsTbody.innerHTML = '';

        if (bookings.length === 0) {
            roomBookingsTbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted">No reservations booked for this day.</td></tr>';
        }

        bookings.forEach(b => {
            // Create delete cancel action if booking belongs to current employee
            let actionBtn = '<span class="text-muted">No actions</span>';
            if (b.user_id === LOGGED_IN_USER_ID) {
                actionBtn = `<button class="btn btn-danger btn-sm" onclick="cancelRoomBooking('${b.id}')">Cancel</button>`;
            }

            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><strong>${b.room_name}</strong></td>
                <td>${b.username === LOGGED_IN_USER_NAME ? 'You' : b.username}</td>
                <td>${b.start_time} - ${b.end_time}</td>
                <td>${b.purpose || '-'}</td>
                <td>${actionBtn}</td>
            `;
            roomBookingsTbody.appendChild(tr);
        });

    } catch (err) {
        console.error('Failed to load room bookings:', err);
    }
}

/**
 * Submits a new meeting room booking.
 */
async function handleRoomBookingSubmit(e) {
    e.preventDefault();

    const selectedDate = getSelectedBookingDate();
    const payload = {
        room_id: parseInt(document.getElementById('room-select-input').value),
        booking_date: selectedDate,
        start_time: document.getElementById('room-start-time').value,
        end_time: document.getElementById('room-end-time').value,
        purpose: document.getElementById('room-booking-purpose').value.trim()
    };

    try {
        const data = await apiRequest('/api/rooms/book', {
            method: 'POST',
            body: JSON.stringify(payload)
        });
        alert(data.message);
        document.getElementById('employee-book-room-form').reset();
        
        // Reset inputs date defaults
        document.getElementById('room-book-date').value = selectedDate;

        // Reload bookings list
        loadRoomBookings(selectedDate);
    } catch (err) {
        alert('Booking failed: ' + err.message);
    }
}

/**
 * Cancels room booking.
 */
window.cancelRoomBooking = async function(bookingId) {
    if (confirm('Are you sure you want to cancel this meeting room reservation?')) {
        try {
            const data = await apiRequest('/api/rooms/cancel', {
                method: 'POST',
                body: JSON.stringify({ booking_id: bookingId })
            });
            alert(data.message);
            loadRoomBookings(getSelectedBookingDate());
        } catch (err) {
            alert('Failed to cancel room booking: ' + err.message);
        }
    }
};


// =========================================================================
// SECTION C: INTERACTIVE PARKING MAP VIEW
// =========================================================================

const pCanvas = document.getElementById('parking-viewer-canvas');
const pCtx = pCanvas ? pCanvas.getContext('2d') : null;

function initParkingViewerEvents() {
    if (!pCanvas || !pCtx) return;

    pCanvas.addEventListener('mousemove', handleParkingViewerMouseMove);
    pCanvas.addEventListener('mouseleave', () => { tooltip.style.display = 'none'; });
    pCanvas.addEventListener('click', handleParkingViewerMouseClick);

    // Sidebar slots buttons
    document.getElementById('btn-book-selected-parking').addEventListener('click', bookSelectedParkingSlot);
    document.getElementById('btn-cancel-selected-parking').addEventListener('click', cancelSelectedParkingSlot);
}

/**
 * Load coordinates and date-specific reservation status for parking map.
 */
async function loadParkingViewerLayout(dateStr) {
    if (!pCanvas) return;

    try {
        // Fetch layout coordinate configurations
        const layout = await apiRequest('/api/parking/layout');
        employeeParkingSlots = layout.slots || [];

        // Fetch bookings for specific date
        const slotsStatus = await apiRequest(`/api/parking/slots?date=${dateStr}`);
        
        // Merge booked statuses and booking ids into local array
        const slotsStatusMap = {};
        slotsStatus.forEach(s => {
            slotsStatusMap[s.id] = s;
        });

        employeeParkingSlots.forEach(slot => {
            const status = slotsStatusMap[slot.id];
            if (status) {
                slot.is_booked = status.is_booked;
                slot.booking_id = status.booking_id;
                slot.booked_by_id = status.booked_by_id;
                slot.booked_by_name = status.booked_by_name;
            }
        });

        const placeholder = document.getElementById('parking-viewer-placeholder-msg');

        if (layout.has_map && layout.map_url) {
            parkingMapImage.onload = () => {
                isParkingImageLoaded = true;
                if (placeholder) placeholder.style.display = 'none';
                
                // Requirement 2: Dynamically scale parking canvas dimensions to loaded image
                pCanvas.width = parkingMapImage.width;
                pCanvas.height = parkingMapImage.height;
                
                drawParkingViewer();
            };
            parkingMapImage.src = layout.map_url + '?t=' + new Date().getTime();
        } else {
            isParkingImageLoaded = false;
            pCanvas.width = 800;
            pCanvas.height = 500;
            if (placeholder) placeholder.style.display = 'block';
            drawParkingViewer();
        }
    } catch (err) {
        console.error('Failed to load employee parking canvas:', err);
    }
}

/**
 * Draws parking canvas. Colors correspond to available or occupied states.
 */
function drawParkingViewer() {
    if (!pCtx) return;

    pCtx.clearRect(0, 0, pCanvas.width, pCanvas.height);

    // 1. Draw image or grid lines
    if (isParkingImageLoaded) {
        pCtx.drawImage(parkingMapImage, 0, 0, pCanvas.width, pCanvas.height);
    } else {
        pCtx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
        pCtx.lineWidth = 1;
        for (let x = 0; x < pCanvas.width; x += 30) {
            pCtx.beginPath();
            pCtx.moveTo(x, 0);
            pCtx.lineTo(x, pCanvas.height);
            pCtx.stroke();
        }
        for (let y = 0; y < pCanvas.height; y += 30) {
            pCtx.beginPath();
            pCtx.moveTo(0, y);
            pCtx.lineTo(pCanvas.width, y);
            pCtx.stroke();
        }
    }

    // 2. Draw slots (Green/Red)
    employeeParkingSlots.forEach(slot => {
        const isSelected = selectedParkingSlot && selectedParkingSlot.id === slot.id;
        
        let color = '#10b981'; // Green available
        if (slot.is_booked) {
            color = '#ef4444'; // Red booked
        }

        pCtx.fillStyle = color;
        pCtx.globalAlpha = isSelected ? 0.95 : 0.65;
        pCtx.fillRect(slot.x, slot.y, slot.width, slot.height);
        pCtx.globalAlpha = 1.0;

        pCtx.strokeStyle = isSelected ? '#ffffff' : color;
        pCtx.lineWidth = isSelected ? 3.5 : 1.5;
        pCtx.strokeRect(slot.x, slot.y, slot.width, slot.height);

        // Labels
        pCtx.fillStyle = '#ffffff';
        pCtx.font = 'bold 11px Inter';
        pCtx.textAlign = 'center';
        pCtx.textBaseline = 'middle';
        pCtx.fillText(slot.slot_number, slot.x + slot.width / 2, slot.y + slot.height / 2 - 8);

        pCtx.fillStyle = 'rgba(255, 255, 255, 0.7)';
        pCtx.font = '9px Inter';
        pCtx.fillText(slot.type.toUpperCase(), slot.x + slot.width / 2, slot.y + slot.height / 2 + 10);
    });
}

function handleParkingViewerMouseMove(e) {
    const rect = pCanvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    let slotFound = false;

    for (let i = 0; i < employeeParkingSlots.length; i++) {
        const slot = employeeParkingSlots[i];
        if (mouseX >= slot.x && mouseX <= slot.x + slot.width &&
            mouseY >= slot.y && mouseY <= slot.y + slot.height) {
            
            let statusText = '<span style="color: #10b981;">Available</span>';
            if (slot.is_booked) {
                const booker = slot.booked_by_name === LOGGED_IN_USER_NAME ? 'You' : slot.booked_by_name;
                statusText = `<span style="color: #ef4444;">Occupied by ${booker}</span>`;
            }

            tooltip.innerHTML = `<strong>Slot: ${slot.slot_number}</strong> (${slot.type.toUpperCase()})<br>Status: ${statusText}`;
            tooltip.style.left = (e.pageX + 12) + 'px';
            tooltip.style.top = (e.pageY + 12) + 'px';
            tooltip.style.display = 'block';
            pCanvas.style.cursor = 'pointer';
            slotFound = true;
            break;
        }
    }

    if (!slotFound) {
        tooltip.style.display = 'none';
        pCanvas.style.cursor = 'default';
    }
}

function handleParkingViewerMouseClick(e) {
    const rect = pCanvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    for (let i = 0; i < employeeParkingSlots.length; i++) {
        const slot = employeeParkingSlots[i];
        if (mouseX >= slot.x && mouseX <= slot.x + slot.width &&
            mouseY >= slot.y && mouseY <= slot.y + slot.height) {
            
            selectedParkingSlot = slot;
            showParkingDetails(slot);
            drawParkingViewer();
            return;
        }
    }

    clearParkingSelection();
}

function showParkingDetails(slot) {
    const emptyState = document.getElementById('parking-details-empty');
    const infoPanel = document.getElementById('parking-info-panel');

    if (!emptyState) return;

    emptyState.style.display = 'none';
    infoPanel.style.display = 'block';

    document.getElementById('detail-parking-number').textContent = slot.slot_number;
    document.getElementById('detail-parking-type').textContent = slot.type.toUpperCase();

    const statusBadge = document.getElementById('detail-parking-status-badge');
    const bookerRow = document.getElementById('detail-parking-booker-row');
    const bookerSpan = document.getElementById('detail-parking-booker');

    const bookBtn = document.getElementById('btn-book-selected-parking');
    const cancelBtn = document.getElementById('btn-cancel-selected-parking');

    bookerRow.style.display = 'none';
    bookBtn.style.display = 'none';
    cancelBtn.style.display = 'none';

    if (slot.is_booked) {
        statusBadge.className = 'badge badge-danger';
        statusBadge.textContent = 'Occupied';
        bookerRow.style.display = 'flex';
        bookerSpan.textContent = slot.booked_by_name === LOGGED_IN_USER_NAME ? 'You' : slot.booked_by_name;
        
        if (slot.booked_by_id === LOGGED_IN_USER_ID) {
            cancelBtn.style.display = 'block';
        }
    } else {
        statusBadge.className = 'badge badge-success';
        statusBadge.textContent = 'Available';
        bookBtn.style.display = 'block';
    }
}

function clearParkingSelection() {
    selectedParkingSlot = null;
    const emptyState = document.getElementById('parking-details-empty');
    const infoPanel = document.getElementById('parking-info-panel');
    if (emptyState && infoPanel) {
        emptyState.style.display = 'block';
        infoPanel.style.display = 'none';
    }
    drawParkingViewer();
}

async function bookSelectedParkingSlot() {
    if (!selectedParkingSlot) return;
    const dateStr = getSelectedBookingDate();

    try {
        const data = await apiRequest('/api/parking/book', {
            method: 'POST',
            body: JSON.stringify({ slot_id: selectedParkingSlot.id, booking_date: dateStr })
        });
        alert(data.message);
        loadParkingViewerLayout(dateStr);
        clearParkingSelection();
    } catch (err) {
        alert('Booking failed: ' + err.message);
    }
}

async function cancelSelectedParkingSlot() {
    if (!selectedParkingSlot || !selectedParkingSlot.booking_id) return;
    const dateStr = getSelectedBookingDate();

    if (confirm('Cancel your parking slot booking for today?')) {
        try {
            const data = await apiRequest('/api/parking/cancel', {
                method: 'POST',
                body: JSON.stringify({ booking_id: selectedParkingSlot.booking_id })
            });
            alert(data.message);
            loadParkingViewerLayout(dateStr);
            clearParkingSelection();
        } catch (err) {
            alert('Failed to cancel parking: ' + err.message);
        }
    }
}


// =========================================================================
// SECTION D: MY ASSIGNED IT EQUIPMENT/ASSETS
// =========================================================================

const employeeAssetsTbody = document.getElementById('employee-assets-tbody');

async function loadMyAssets() {
    if (!employeeAssetsTbody) return;

    try {
        const assets = await apiRequest('/api/assets/my');
        employeeAssetsTbody.innerHTML = '';

        if (assets.length === 0) {
            employeeAssetsTbody.innerHTML = '<tr><td colspan="4" class="text-center text-muted">No hardware equipment currently registered to your account.</td></tr>';
        }

        assets.forEach(a => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><strong>${a.serial_number}</strong></td>
                <td>${a.type.toUpperCase()}</td>
                <td>${a.model}</td>
                <td>${a.assigned_date}</td>
            `;
            employeeAssetsTbody.appendChild(tr);
        });

    } catch (err) {
        console.error('Failed to load assigned assets:', err);
    }
}
