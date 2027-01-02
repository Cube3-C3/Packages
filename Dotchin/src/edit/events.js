

const editingEvents = new Set([
  'INSERT', 'REPLACE', 'DELETE', 'AUTO', 'FRACTION_DELETE', 'DELETE_SELECTION',
  'WRAP_SELECTION', 'UNWRAP_SELECTION', 'SPATIAL', 'ROOT_HORIZONTAL', 'ROOT_DEGREE_EXIT'
]);
const isEditingEvent = type => editingEvents.has(type);
