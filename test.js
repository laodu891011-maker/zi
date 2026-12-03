const code = `
        setLayers([{ id: newId, name: "图层 1", orderIndex: 1, visible: true, locked: false }]);
`;
// Let's check where the error is.
// The error is: Uncaught TypeError: Cannot read properties of undefined (reading 'id')
// Wait, if activeLayerId is null, it evaluates `targetLayerId = layers[0].id` when `layers.length > 0`. This is fine.
// What if layers is an empty array? `!targetLayerId && layers.length > 0` evaluates to false. So `targetLayerId` is still null.
// Then `if (!targetLayerId)` executes, it creates a new ID, sets `targetLayerId = newId`, calls `setLayers([{...}])`, and `setActiveLayerId(newId)`.
// `setLayers` is asynchronous in React.
// Could it be something else reading `.id`?
