// =========================================================================
// ADMIN INTERACTIVE CANVAS & CONSOLES HANDLER
// =========================================================================

// Global admin state for Office Floor Map Designer
let seats = [];
let rooms = [];
let selectedElement = null; // References current clicked object {type: 'seat'|'room', index: idx}
let draggedElement = null;  // Object reference
let dragOffset = { x: 0, y: 0 };
let floorMapImage = new Image();
let isImageLoaded = false;

// Global admin state for Parking Map Designer
let parkingSlots = [];
let selectedParkingSlot = null; // References {type: 'slot', index: idx}
let draggedParkingSlot = null;  // Object reference
let parkingDragOffset = { x: 0, y: 0 };
let parkingMapImage = new Image();
let isParkingImageLoaded = false;

document.addEventListener('DOMContentLoaded', () => {
    // 1. Initial Load of resources
    loadEditorLayout();
    loadAssetsConsole();
    loadResourcesConsole();

    // 2. Tab Listeners to reload data when switching tabs
    document.addEventListener('workplaceTabChanged', (e) => {
        const tabId = e.detail.tabId;
        if (tabId === 'floor-designer') {
            loadEditorLayout();
        } else if (tabId === 'parking-designer') {
            loadParkingEditorLayout();
        } else if (tabId === 'asset-manager') {
            loadAssetsConsole();
        } else if (tabId === 'resources-manager') {
            loadResourcesConsole();
        }
    });

    // 3. Hook canvas events for both Floor Map and Parking
    initCanvasEvents();
    initParkingCanvasEvents();

    // 4. Asset form submit listeners
    initAssetForms();

    // 5. Resources forms submit listeners
    initResourceForms();
});

// =========================================================================
// SECTION A: CANVAS FLOOR EDITOR LOGIC
// =========================================================================

const canvas = document.getElementById('floor-editor-canvas');
const ctx = canvas ? canvas.getContext('2d') : null;
const coordsText = document.getElementById('canvas-coordinates');

function initCanvasEvents() {
    if (!canvas || !ctx) return;

    // Load background file uploader action
    const uploader = document.getElementById('floor-map-uploader');
    uploader.addEventListener('change', uploadBackgroundImage);

    // Canvas Designer control actions
    document.getElementById('btn-add-seat-editor').addEventListener('click', addSeatToCanvas);
    document.getElementById('btn-add-room-editor').addEventListener('click', addRoomToCanvas);
    document.getElementById('btn-save-layout').addEventListener('click', saveCanvasPositions);

    // Mouse listeners for Canvas
    canvas.addEventListener('mousedown', handleMouseDown);
    canvas.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp); // Listen on window in case cursor leaves canvas

    // Inspector input event listeners (dynamic redraw as user types details)
    document.getElementById('seat-prop-name').addEventListener('input', (e) => {
        if (selectedElement && selectedElement.type === 'seat') {
            seats[selectedElement.index].name = e.target.value;
            drawEditor();
        }
    });
    
    document.getElementById('seat-prop-status').addEventListener('change', (e) => {
        if (selectedElement && selectedElement.type === 'seat') {
            seats[selectedElement.index].status = e.target.value;
            drawEditor();
        }
    });

    document.getElementById('room-prop-name').addEventListener('input', (e) => {
        if (selectedElement && selectedElement.type === 'room') {
            rooms[selectedElement.index].name = e.target.value;
            drawEditor();
        }
    });

    document.getElementById('room-prop-capacity').addEventListener('input', (e) => {
        if (selectedElement && selectedElement.type === 'room') {
            rooms[selectedElement.index].capacity = parseInt(e.target.value) || 0;
            drawEditor();
        }
    });

    document.getElementById('room-prop-w').addEventListener('input', (e) => {
        if (selectedElement && selectedElement.type === 'room') {
            rooms[selectedElement.index].width = parseInt(e.target.value) || 40;
            drawEditor();
        }
    });

    document.getElementById('room-prop-h').addEventListener('input', (e) => {
        if (selectedElement && selectedElement.type === 'room') {
            rooms[selectedElement.index].height = parseInt(e.target.value) || 40;
            drawEditor();
        }
    });

    // Delete buttons inside inspector
    document.getElementById('btn-delete-seat-prop').addEventListener('click', deleteSelectedElement);
    document.getElementById('btn-delete-room-prop').addEventListener('click', deleteSelectedElement);
}

/**
 * Loads layout positions from backend API and draws the Canvas.
 */
async function loadEditorLayout() {
    if (!canvas) return;

    try {
        const data = await apiRequest('/api/layout');
        seats = data.seats || [];
        rooms = data.rooms || [];
        
        const placeholder = document.getElementById('canvas-placeholder-msg');

        if (data.has_map && data.map_url) {
            // Load map background
            floorMapImage.onload = () => {
                isImageLoaded = true;
                if (placeholder) placeholder.style.display = 'none';
                
                // Requirement 2: Scale canvas dynamically to the loaded image's dimensions
                canvas.width = floorMapImage.width;
                canvas.height = floorMapImage.height;
                
                drawEditor();
            };
            floorMapImage.src = data.map_url + '?t=' + new Date().getTime(); // Prevent cache
        } else {
            isImageLoaded = false;
            // Fallback to default canvas sizing if no image is uploaded
            canvas.width = 800;
            canvas.height = 500;
            if (placeholder) placeholder.style.display = 'block';
            drawEditor();
        }
    } catch (err) {
        alert('Failed to load canvas layout: ' + err.message);
    }
}

/**
 * Renders background image/grids, seats, meeting rooms, and highlighting selection box.
 */
function drawEditor() {
    if (!ctx) return;
    
    // Clear canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // 1. Draw Background Image or dashed layout grid
    if (isImageLoaded) {
        ctx.drawImage(floorMapImage, 0, 0, canvas.width, canvas.height);
    } else {
        // Draw grid patterns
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

    // 2. Draw Meeting Rooms (translucent blue rectangles)
    rooms.forEach((room, idx) => {
        const isSelected = selectedElement && selectedElement.type === 'room' && selectedElement.index === idx;
        
        ctx.fillStyle = isSelected ? 'rgba(99, 102, 241, 0.3)' : 'rgba(99, 102, 241, 0.15)';
        ctx.strokeStyle = isSelected ? '#818cf8' : 'rgba(99, 102, 241, 0.6)';
        ctx.lineWidth = isSelected ? 3 : 2;

        // Draw Room Box
        ctx.fillRect(room.x, room.y, room.width, room.height);
        ctx.strokeRect(room.x, room.y, room.width, room.height);

        // Draw text
        ctx.fillStyle = '#ffffff';
        ctx.font = '500 12px Inter';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(room.name, room.x + room.width / 2, room.y + room.height / 2 - 8);
        
        ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
        ctx.font = '10px Inter';
        ctx.fillText(`Cap: ${room.capacity}`, room.x + room.width / 2, room.y + room.height / 2 + 10);
    });

    // 3. Draw Seats (green available circles or yellow reserved circles)
    seats.forEach((seat, idx) => {
        const isSelected = selectedElement && selectedElement.type === 'seat' && selectedElement.index === idx;
        
        // Determing color
        let color = '#10b981'; // green available
        if (seat.status === 'reserved') {
            color = '#f59e0b'; // yellow reserved
        } else if (seat.status === 'booked') {
            color = '#ef4444'; // red booked
        }

        // Draw seat Circle (x, y coordinates indicate center of seat circle)
        ctx.beginPath();
        ctx.arc(seat.x, seat.y, 18, 0, 2 * Math.PI);
        ctx.fillStyle = color;
        ctx.globalAlpha = isSelected ? 0.9 : 0.65;
        ctx.fill();
        ctx.globalAlpha = 1.0;

        ctx.strokeStyle = isSelected ? '#ffffff' : color;
        ctx.lineWidth = isSelected ? 3 : 1.5;
        ctx.stroke();

        // Draw label
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 10px Inter';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(seat.name, seat.x, seat.y);
    });
}

/**
 * Handle mouse select down. Checks collisions with seats or rooms to enable dragging.
 */
function handleMouseDown(e) {
    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    selectedElement = null;
    draggedElement = null;

    // 1. Check Collision with Seats (circles - center x, y, radius = 20)
    for (let i = seats.length - 1; i >= 0; i--) {
        const seat = seats[i];
        const dist = Math.hypot(mouseX - seat.x, mouseY - seat.y);
        if (dist <= 20) {
            selectedElement = { type: 'seat', index: i };
            draggedElement = seat;
            dragOffset = { x: mouseX - seat.x, y: mouseY - seat.y };
            updatePropertiesPanel();
            drawEditor();
            return;
        }
    }

    // 2. Check Collision with Meeting Rooms (rectangles)
    for (let i = rooms.length - 1; i >= 0; i--) {
        const room = rooms[i];
        if (mouseX >= room.x && mouseX <= room.x + room.width &&
            mouseY >= room.y && mouseY <= room.y + room.height) {
            selectedElement = { type: 'room', index: i };
            draggedElement = room;
            dragOffset = { x: mouseX - room.x, y: mouseY - room.y };
            updatePropertiesPanel();
            drawEditor();
            return;
        }
    }

    // No element hit - deselect all
    updatePropertiesPanel();
    drawEditor();
}

/**
 * Handles mouse movement. Drags active element and updates coordinates feedback on status bar.
 */
function handleMouseMove(e) {
    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    if (coordsText) {
        coordsText.textContent = `X: ${Math.round(mouseX)}, Y: ${Math.round(mouseY)}`;
    }

    if (draggedElement) {
        if (selectedElement.type === 'seat') {
            draggedElement.x = Math.round(mouseX - dragOffset.x);
            draggedElement.y = Math.round(mouseY - dragOffset.y);
            
            // Sync with sidebar inputs
            document.getElementById('seat-prop-x').value = draggedElement.x;
            document.getElementById('seat-prop-y').value = draggedElement.y;
        } else {
            draggedElement.x = Math.round(mouseX - dragOffset.x);
            draggedElement.y = Math.round(mouseY - dragOffset.y);

            document.getElementById('room-prop-x').value = draggedElement.x;
            document.getElementById('room-prop-y').value = draggedElement.y;
        }
        drawEditor();
    }
}

/**
 * Handles mouse button releases. Clear dragging references.
 */
function handleMouseUp() {
    draggedElement = null;
}

/**
 * Updates inspector panels with properties of selected element.
 */
function updatePropertiesPanel() {
    const emptyState = document.getElementById('properties-empty-state');
    const seatForm = document.getElementById('seat-properties-form');
    const roomForm = document.getElementById('room-properties-form');

    if (!emptyState) return;

    // Reset forms
    emptyState.style.display = 'none';
    seatForm.style.display = 'none';
    roomForm.style.display = 'none';

    if (!selectedElement) {
        emptyState.style.display = 'block';
        return;
    }

    if (selectedElement.type === 'seat') {
        seatForm.style.display = 'block';
        const seat = seats[selectedElement.index];
        document.getElementById('seat-prop-name').value = seat.name;
        document.getElementById('seat-prop-status').value = seat.status;
        document.getElementById('seat-prop-x').value = seat.x;
        document.getElementById('seat-prop-y').value = seat.y;
    } else if (selectedElement.type === 'room') {
        roomForm.style.display = 'block';
        const room = rooms[selectedElement.index];
        document.getElementById('room-prop-name').value = room.name;
        document.getElementById('room-prop-capacity').value = room.capacity;
        document.getElementById('room-prop-w').value = room.width;
        document.getElementById('room-prop-h').value = room.height;
        document.getElementById('room-prop-x').value = room.x;
        document.getElementById('room-prop-y').value = room.y;
    }
}

/**
 * Adds a new seat object to canvas.
 */
function addSeatToCanvas() {
    const seatNum = seats.length + 1;
    const newSeat = {
        name: `Seat ${seatNum}`,
        status: 'available',
        x: 150,
        y: 150,
        width: 40,
        height: 40
    };
    seats.push(newSeat);
    selectedElement = { type: 'seat', index: seats.length - 1 };
    updatePropertiesPanel();
    drawEditor();
}

/**
 * Adds a new meeting room to canvas.
 */
function addRoomToCanvas() {
    const roomNum = rooms.length + 1;
    const newRoom = {
        name: `Conference Room ${roomNum}`,
        capacity: 6,
        x: 350,
        y: 200,
        width: 120,
        height: 90
    };
    rooms.push(newRoom);
    selectedElement = { type: 'room', index: rooms.length - 1 };
    updatePropertiesPanel();
    drawEditor();
}

/**
 * Deletes selected element from floor plan designer.
 */
function deleteSelectedElement() {
    if (!selectedElement) return;

    if (confirm('Are you sure you want to delete this element from the floor map?')) {
        if (selectedElement.type === 'seat') {
            seats.splice(selectedElement.index, 1);
        } else {
            rooms.splice(selectedElement.index, 1);
        }
        selectedElement = null;
        updatePropertiesPanel();
        drawEditor();
    }
}

/**
 * Uploads background floor map layout image.
 */
async function uploadBackgroundImage(e) {
    const file = e.target.files[0];
    if (!file) return;

    const formData = new FormData();
    formData.append('file', file);

    try {
        const response = await fetch('/api/layout/upload_image', {
            method: 'POST',
            body: formData
        });
        const data = await response.json();
        
        if (response.ok) {
            alert('Floor map background updated.');
            loadEditorLayout();
        } else {
            alert('Upload failed: ' + (data.error || 'Unknown error'));
        }
    } catch (err) {
        alert('Image upload error: ' + err.message);
    }
}

/**
 * Sends current arrays of seats/rooms configurations to DB.
 */
async function saveCanvasPositions() {
    try {
        const data = await apiRequest('/api/layout/save', {
            method: 'POST',
            body: JSON.stringify({ seats, rooms })
        });
        if (data.success) {
            alert('Floor layout coordinates saved successfully!');
            loadEditorLayout();
        }
    } catch (err) {
        alert('Failed to save layout: ' + err.message);
    }
}


// =========================================================================
// SECTION B: CANVAS PARKING EDITOR LOGIC
// =========================================================================

const parkingCanvas = document.getElementById('parking-editor-canvas');
const parkingCtx = parkingCanvas ? parkingCanvas.getContext('2d') : null;
const parkingCoordsText = document.getElementById('parking-canvas-coordinates');

function initParkingCanvasEvents() {
    if (!parkingCanvas || !parkingCtx) return;

    // Parking Map uploader
    const uploader = document.getElementById('parking-map-uploader');
    uploader.addEventListener('change', uploadParkingBackgroundImage);

    // Parking Designer controls
    document.getElementById('btn-add-car-slot').addEventListener('click', addCarSlotToCanvas);
    document.getElementById('btn-add-bike-slot').addEventListener('click', addBikeSlotToCanvas);
    document.getElementById('btn-save-parking-layout').addEventListener('click', saveParkingCanvasPositions);

    // Mouse listeners for Parking Canvas
    parkingCanvas.addEventListener('mousedown', handleParkingMouseDown);
    parkingCanvas.addEventListener('mousemove', handleParkingMouseMove);
    window.addEventListener('mouseup', handleParkingMouseUp);

    // Inspector forms input changes
    document.getElementById('parking-prop-number').addEventListener('input', (e) => {
        if (selectedParkingSlot && selectedParkingSlot.type === 'slot') {
            parkingSlots[selectedParkingSlot.index].slot_number = e.target.value;
            drawParkingEditor();
        }
    });

    document.getElementById('parking-prop-type').addEventListener('change', (e) => {
        if (selectedParkingSlot && selectedParkingSlot.type === 'slot') {
            const slot = parkingSlots[selectedParkingSlot.index];
            slot.type = e.target.value;
            // Overwrite dimensions based on vehicle type selection
            if (slot.type === 'car') {
                slot.width = 60;
                slot.height = 120;
            } else {
                slot.width = 40;
                slot.height = 80;
            }
            document.getElementById('parking-prop-w').value = slot.width;
            document.getElementById('parking-prop-h').value = slot.height;
            drawParkingEditor();
        }
    });

    document.getElementById('btn-delete-parking-slot-prop').addEventListener('click', deleteSelectedParkingSlot);
}

/**
 * Loads coordinates from backend and draws parking designer canvas.
 */
async function loadParkingEditorLayout() {
    if (!parkingCanvas) return;

    try {
        const data = await apiRequest('/api/parking/layout');
        parkingSlots = data.slots || [];
        
        const placeholder = document.getElementById('parking-canvas-placeholder-msg');

        if (data.has_map && data.map_url) {
            parkingMapImage.onload = () => {
                isParkingImageLoaded = true;
                if (placeholder) placeholder.style.display = 'none';
                
                // Requirement 2: Dynamically scale parking canvas dimensions to loaded image
                parkingCanvas.width = parkingMapImage.width;
                parkingCanvas.height = parkingMapImage.height;
                
                drawParkingEditor();
            };
            parkingMapImage.src = data.map_url + '?t=' + new Date().getTime();
        } else {
            isParkingImageLoaded = false;
            parkingCanvas.width = 800;
            parkingCanvas.height = 500;
            if (placeholder) placeholder.style.display = 'block';
            drawParkingEditor();
        }
    } catch (err) {
        alert('Failed to load parking layout: ' + err.message);
    }
}

/**
 * Renders parking canvas background, slots coordinates, and highlighted selected slot.
 */
function drawParkingEditor() {
    if (!parkingCtx) return;

    parkingCtx.clearRect(0, 0, parkingCanvas.width, parkingCanvas.height);

    // 1. Draw image or grid lines
    if (isParkingImageLoaded) {
        parkingCtx.drawImage(parkingMapImage, 0, 0, parkingCanvas.width, parkingCanvas.height);
    } else {
        parkingCtx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
        parkingCtx.lineWidth = 1;
        for (let x = 0; x < parkingCanvas.width; x += 30) {
            parkingCtx.beginPath();
            parkingCtx.moveTo(x, 0);
            parkingCtx.lineTo(x, parkingCanvas.height);
            parkingCtx.stroke();
        }
        for (let y = 0; y < parkingCanvas.height; y += 30) {
            parkingCtx.beginPath();
            parkingCtx.moveTo(0, y);
            parkingCtx.lineTo(parkingCanvas.width, y);
            parkingCtx.stroke();
        }
    }

    // 2. Draw slots (represented as car shapes or standard slots rectangles)
    parkingSlots.forEach((slot, idx) => {
        const isSelected = selectedParkingSlot && selectedParkingSlot.index === idx;

        parkingCtx.fillStyle = isSelected ? 'rgba(16, 185, 129, 0.35)' : 'rgba(99, 102, 241, 0.15)';
        parkingCtx.strokeStyle = isSelected ? '#10b981' : 'rgba(99, 102, 241, 0.6)';
        parkingCtx.lineWidth = isSelected ? 3.5 : 2;

        // Draw rectangle
        parkingCtx.fillRect(slot.x, slot.y, slot.width, slot.height);
        parkingCtx.strokeRect(slot.x, slot.y, slot.width, slot.height);

        // Draw labels
        parkingCtx.fillStyle = '#ffffff';
        parkingCtx.font = 'bold 11px Inter';
        parkingCtx.textAlign = 'center';
        parkingCtx.textBaseline = 'middle';
        parkingCtx.fillText(slot.slot_number, slot.x + slot.width / 2, slot.y + slot.height / 2 - 8);

        parkingCtx.fillStyle = 'rgba(255, 255, 255, 0.7)';
        parkingCtx.font = '9px Inter';
        parkingCtx.fillText(slot.type.toUpperCase(), slot.x + slot.width / 2, slot.y + slot.height / 2 + 10);
    });
}

function handleParkingMouseDown(e) {
    const rect = parkingCanvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    selectedParkingSlot = null;
    draggedParkingSlot = null;

    // Check collision (rectangular bounds check)
    for (let i = parkingSlots.length - 1; i >= 0; i--) {
        const slot = parkingSlots[i];
        if (mouseX >= slot.x && mouseX <= slot.x + slot.width &&
            mouseY >= slot.y && mouseY <= slot.y + slot.height) {
            
            selectedParkingSlot = { type: 'slot', index: i };
            draggedParkingSlot = slot;
            parkingDragOffset = { x: mouseX - slot.x, y: mouseY - slot.y };
            updateParkingPropertiesPanel();
            drawParkingEditor();
            return;
        }
    }

    updateParkingPropertiesPanel();
    drawParkingEditor();
}

function handleParkingMouseMove(e) {
    const rect = parkingCanvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    if (parkingCoordsText) {
        parkingCoordsText.textContent = `X: ${Math.round(mouseX)}, Y: ${Math.round(mouseY)}`;
    }

    if (draggedParkingSlot) {
        draggedParkingSlot.x = Math.round(mouseX - parkingDragOffset.x);
        draggedParkingSlot.y = Math.round(mouseY - parkingDragOffset.y);

        document.getElementById('parking-prop-x').value = draggedParkingSlot.x;
        document.getElementById('parking-prop-y').value = draggedParkingSlot.y;

        drawParkingEditor();
    }
}

function handleParkingMouseUp() {
    draggedParkingSlot = null;
}

function updateParkingPropertiesPanel() {
    const emptyState = document.getElementById('parking-properties-empty-state');
    const formWrapper = document.getElementById('parking-slot-properties-form');

    if (!emptyState) return;

    emptyState.style.display = 'none';
    formWrapper.style.display = 'none';

    if (!selectedParkingSlot) {
        emptyState.style.display = 'block';
        return;
    }

    formWrapper.style.display = 'block';
    const slot = parkingSlots[selectedParkingSlot.index];
    document.getElementById('parking-prop-number').value = slot.slot_number;
    document.getElementById('parking-prop-type').value = slot.type;
    document.getElementById('parking-prop-w').value = slot.width;
    document.getElementById('parking-prop-h').value = slot.height;
    document.getElementById('parking-prop-x').value = slot.x;
    document.getElementById('parking-prop-y').value = slot.y;
}

function addCarSlotToCanvas() {
    const slotNum = parkingSlots.length + 1;
    const newSlot = {
        slot_number: `P-CAR-${slotNum.toString().padStart(2, '0')}`,
        type: 'car',
        x: 100,
        y: 100,
        width: 60,
        height: 120
    };
    parkingSlots.push(newSlot);
    selectedParkingSlot = { type: 'slot', index: parkingSlots.length - 1 };
    updateParkingPropertiesPanel();
    drawParkingEditor();
}

function addBikeSlotToCanvas() {
    const slotNum = parkingSlots.length + 1;
    const newSlot = {
        slot_number: `P-BIKE-${slotNum.toString().padStart(2, '0')}`,
        type: 'bike',
        x: 150,
        y: 150,
        width: 40,
        height: 80
    };
    parkingSlots.push(newSlot);
    selectedParkingSlot = { type: 'slot', index: parkingSlots.length - 1 };
    updateParkingPropertiesPanel();
    drawParkingEditor();
}

function deleteSelectedParkingSlot() {
    if (!selectedParkingSlot) return;

    if (confirm('Are you sure you want to delete this parking slot from the designer?')) {
        parkingSlots.splice(selectedParkingSlot.index, 1);
        selectedParkingSlot = null;
        updateParkingPropertiesPanel();
        drawParkingEditor();
    }
}

async function uploadParkingBackgroundImage(e) {
    const file = e.target.files[0];
    if (!file) return;

    const formData = new FormData();
    formData.append('file', file);

    try {
        const response = await fetch('/api/parking/layout/upload_image', {
            method: 'POST',
            body: formData
        });
        const data = await response.json();
        
        if (response.ok) {
            alert('Parking floor plan background updated successfully.');
            loadParkingEditorLayout();
        } else {
            alert('Upload failed: ' + (data.error || 'Unknown error'));
        }
    } catch (err) {
        alert('Image upload error: ' + err.message);
    }
}

async function saveParkingCanvasPositions() {
    try {
        const data = await apiRequest('/api/parking/layout/save', {
            method: 'POST',
            body: JSON.stringify({ slots: parkingSlots })
        });
        if (data.success) {
            alert('Parking slots layout coordinates saved successfully!');
            loadParkingEditorLayout();
        }
    } catch (err) {
        alert('Failed to save parking slots layout: ' + err.message);
    }
}


// =========================================================================
// SECTION C: ASSETS MANAGEMENT CONSOLE LOGIC
// =========================================================================

const assetsTbody = document.getElementById('assets-list-tbody');
const assetHistoryTbody = document.getElementById('assets-history-tbody');
const assignAssetSelect = document.getElementById('assign-asset-select');
const assetSeatSelect = document.getElementById('asset-seat');

function initAssetForms() {
    if (!assetsTbody) return;

    // Asset Add/Edit form submission handler
    const assetForm = document.getElementById('admin-asset-form');
    assetForm.addEventListener('submit', handleAssetFormSubmit);

    // Cancel edit button handler
    const cancelEditBtn = document.getElementById('btn-cancel-asset-edit');
    cancelEditBtn.addEventListener('click', resetAssetForm);

    // Asset assign form submission handler
    const assignForm = document.getElementById('admin-assign-asset-form');
    assignForm.addEventListener('submit', handleAssignAssetSubmit);
}

/**
 * Loads assets lists, populates the table catalog and the dropdown of available equipment.
 */
async function loadAssetsConsole() {
    if (!assetsTbody) return;

    try {
        // Fetch current seats list first to populate the asset seat dropdown options
        const layout = await apiRequest('/api/layout');
        const seatsList = layout.seats || [];
        
        if (assetSeatSelect) {
            assetSeatSelect.innerHTML = '<option value="">-- None (Unassigned) --</option>';
            seatsList.forEach(s => {
                const opt = document.createElement('option');
                opt.value = s.id;
                opt.textContent = s.name;
                assetSeatSelect.appendChild(opt);
            });
        }

        // Fetch current assets list
        const assets = await apiRequest('/api/assets');
        
        // 1. Populate Assets inventory table
        assetsTbody.innerHTML = '';
        assignAssetSelect.innerHTML = '<option value="">-- Select Available Asset --</option>';

        if (assets.length === 0) {
            assetsTbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted">No assets registered yet.</td></tr>';
        }

        assets.forEach(a => {
            // Build Status label
            let badgeClass = 'badge-success';
            if (a.status === 'assigned') badgeClass = 'badge-danger';
            if (a.status === 'maintenance') badgeClass = 'badge-warning';

            const statusBadge = `<span class="badge ${badgeClass}">${a.status}</span>`;
            
            // Build owner details (could be assigned to user OR located at a seat)
            let holder = '<span class="text-muted">-</span>';
            if (a.assigned_to) {
                holder = `Employee: <strong>${a.assigned_to}</strong>`;
            } else if (a.seat_name) {
                holder = `Seat: <strong>${a.seat_name}</strong>`;
            }
            
            // Build action buttons
            let actions = `<button class="btn btn-secondary btn-sm" onclick="editAssetForm('${a.id}', '${a.serial_number}', '${a.type}', '${a.model}', '${a.status}', '${a.seat_id || ""}')">Edit</button> `;
            if (a.status === 'assigned') {
                actions += `<button class="btn btn-outline btn-sm" onclick="returnAsset('${a.assignment_id}')">Return</button> `;
            }
            actions += `<button class="btn btn-danger btn-sm" onclick="deleteAsset('${a.id}')">Delete</button>`;

            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><strong>${a.serial_number}</strong></td>
                <td>${a.type.toUpperCase()}</td>
                <td>${a.model}</td>
                <td>${statusBadge}</td>
                <td>${holder}</td>
                <td>${actions}</td>
            `;
            assetsTbody.appendChild(tr);

            // 2. Populate available assets option list for assign dropdown (can only assign to users if not located at a seat)
            if (a.status === 'available' && !a.seat_id) {
                const opt = document.createElement('option');
                opt.value = a.id;
                opt.textContent = `${a.serial_number} - ${a.model} (${a.type})`;
                assignAssetSelect.appendChild(opt);
            }
        });

        // 3. Populate history log table
        loadAssetHistory();

    } catch (err) {
        console.error('Failed to load assets list:', err);
    }
}

/**
 * Loads full assignment logs list.
 */
async function loadAssetHistory() {
    if (!assetHistoryTbody) return;

    try {
        const history = await apiRequest('/api/assets/history');
        assetHistoryTbody.innerHTML = '';

        if (history.length === 0) {
            assetHistoryTbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted">No assignment logs found.</td></tr>';
        }

        history.forEach(h => {
            const returned = h.returned_date ? h.returned_date : '<span class="badge badge-success">Active Hold</span>';
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${h.assigned_date}</td>
                <td>${returned}</td>
                <td><strong>${h.serial_number}</strong></td>
                <td>${h.model}</td>
                <td>${h.type.toUpperCase()}</td>
                <td>${h.assigned_to}</td>
                <td>${h.notes || '-'}</td>
            `;
            assetHistoryTbody.appendChild(tr);
        });
    } catch (err) {
        console.error('History load error:', err);
    }
}

/**
 * Submits adding or editing requests for assets.
 */
async function handleAssetFormSubmit(e) {
    e.preventDefault();

    const assetId = document.getElementById('asset-form-id').value;
    const serial = document.getElementById('asset-serial').value.trim();
    const type = document.getElementById('asset-type').value;
    const model = document.getElementById('asset-model').value.trim();
    const status = document.getElementById('asset-status').value;
    const seatId = document.getElementById('asset-seat').value; // Get seat_id

    const payload = { serial_number: serial, type, model, status, seat_id: seatId };
    const url = assetId ? `/api/assets/edit/${assetId}` : '/api/assets/add';

    try {
        const data = await apiRequest(url, {
            method: 'POST',
            body: JSON.stringify(payload)
        });
        alert(data.message || 'Asset saved successfully!');
        resetAssetForm();
        loadAssetsConsole();
    } catch (err) {
        alert('Operation failed: ' + err.message);
    }
}

/**
 * Populates Edit details to inputs.
 */
window.editAssetForm = function(id, serial, type, model, status, seatId) {
    document.getElementById('asset-form-title').textContent = 'Modify Asset Details';
    document.getElementById('asset-form-id').value = id;
    document.getElementById('asset-serial').value = serial;
    document.getElementById('asset-type').value = type;
    document.getElementById('asset-model').value = model;
    if (assetSeatSelect) {
        assetSeatSelect.value = seatId;
    }
    
    // Shows status selection box during modification
    document.getElementById('asset-form-status-group').style.display = 'block';
    document.getElementById('asset-status').value = status;

    document.getElementById('btn-save-asset').textContent = 'Save Changes';
    document.getElementById('btn-cancel-asset-edit').style.display = 'inline-flex';
};

/**
 * Clears form fields.
 */
function resetAssetForm() {
    document.getElementById('asset-form-title').textContent = 'Register New Asset';
    document.getElementById('asset-form-id').value = '';
    document.getElementById('admin-asset-form').reset();
    if (assetSeatSelect) {
        assetSeatSelect.value = '';
    }

    document.getElementById('asset-form-status-group').style.display = 'none';
    document.getElementById('btn-save-asset').textContent = 'Register';
    document.getElementById('btn-cancel-asset-edit').style.display = 'none';
}

/**
 * Handles asset assignments.
 */
async function handleAssignAssetSubmit(e) {
    e.preventDefault();

    const asset_id = parseInt(document.getElementById('assign-asset-select').value);
    const user_id = parseInt(document.getElementById('assign-employee-select').value);
    const notes = document.getElementById('assign-notes').value.trim();

    try {
        const data = await apiRequest('/api/assets/assign', {
            method: 'POST',
            body: JSON.stringify({ asset_id, user_id, notes })
        });
        alert(data.message);
        document.getElementById('admin-assign-asset-form').reset();
        loadAssetsConsole();
    } catch (err) {
        alert('Assignment failed: ' + err.message);
    }
}

/**
 * Triggers equipment returns.
 */
window.returnAsset = async function(assignmentId) {
    if (confirm('Verify return of this hardware asset? This resets status to available.')) {
        try {
            const data = await apiRequest(`/api/assets/return/${assignmentId}`, { method: 'POST' });
            alert(data.message);
            loadAssetsConsole();
        } catch (err) {
            alert('Failed to return asset: ' + err.message);
        }
    }
};

/**
 * Deletes an asset.
 */
window.deleteAsset = async function(id) {
    if (confirm('Permanently delete this hardware asset from inventory? This removes all allocation logs.')) {
        try {
            const data = await apiRequest(`/api/assets/delete/${id}`, { method: 'POST' });
            alert(data.message);
            loadAssetsConsole();
        } catch (err) {
            alert('Failed to delete asset: ' + err.message);
        }
    }
};


// =========================================================================
// SECTION D: ROOMS & PARKING CONSOLE
// =========================================================================

const roomsTbody = document.getElementById('admin-rooms-tbody');
const parkingTbody = document.getElementById('admin-parking-tbody');

function initResourceForms() {
    if (!roomsTbody) return;

    // Room form - wrapped safely in case form does not exist in HTML
    const roomForm = document.getElementById('admin-create-room-form');
    if (roomForm) {
        roomForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const name = document.getElementById('room-create-name').value.trim();
            const capacity = parseInt(document.getElementById('room-create-capacity').value);

            try {
                const data = await apiRequest('/api/rooms/create', {
                    method: 'POST',
                    body: JSON.stringify({ name, capacity })
                });
                alert(data.message);
                roomForm.reset();
                loadResourcesConsole();
            } catch (err) {
                alert('Failed to create room: ' + err.message);
            }
        });
    }

    // Parking slot form
    document.getElementById('admin-create-parking-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const slot_number = document.getElementById('parking-create-number').value.trim();
        const type = document.getElementById('parking-create-type').value;

        try {
            const data = await apiRequest('/api/parking/create', {
                method: 'POST',
                body: JSON.stringify({ slot_number, type })
            });
            alert(data.message);
            document.getElementById('admin-create-parking-form').reset();
            loadResourcesConsole();
        } catch (err) {
            alert('Failed to create parking slot: ' + err.message);
        }
    });
}

/**
 * Loads rooms and parking data lists onto tab 3 tables.
 */
async function loadResourcesConsole() {
    if (!roomsTbody) return;

    try {
        // 1. Fetch Rooms
        const roomsList = await apiRequest('/api/rooms');
        roomsTbody.innerHTML = '';
        if (roomsList.length === 0) {
            roomsTbody.innerHTML = '<tr><td colspan="4" class="text-center text-muted">No rooms registered yet.</td></tr>';
        }
        roomsList.forEach(r => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><strong>${r.id}</strong></td>
                <td>${r.name}</td>
                <td>${r.capacity} Persons</td>
                <td>X: ${r.x}, Y: ${r.y} (${r.width}x${r.height})</td>
            `;
            roomsTbody.appendChild(tr);
        });

        // 2. Fetch Parking slots (default to current date status check)
        const parkingList = await apiRequest('/api/parking/slots');
        parkingTbody.innerHTML = '';
        if (parkingList.length === 0) {
            parkingTbody.innerHTML = '<tr><td colspan="4" class="text-center text-muted">No slots registered yet.</td></tr>';
        }
        parkingList.forEach(p => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><strong>${p.id}</strong></td>
                <td>${p.slot_number}</td>
                <td>${p.type.toUpperCase()}</td>
                <td><span class="badge ${p.is_booked ? 'badge-danger' : 'badge-success'}">${p.is_booked ? 'Occupied (Today)' : 'Available'}</span></td>
            `;
            parkingTbody.appendChild(tr);
        });

    } catch (err) {
        console.error('Failed to load resources lists:', err);
    }
}
