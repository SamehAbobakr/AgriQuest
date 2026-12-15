// Arabic counted nouns: 1 / 2 / 3-10 / 11+
export const modulesLabel = (n) => (n === 1 ? 'موديول واحد' : n === 2 ? 'موديولان' : n <= 10 ? `${n} موديولات` : `${n} موديولًا`);
export const roomsLabel = (n) => (n === 1 ? 'غرفة واحدة' : n === 2 ? 'غرفتان' : n <= 10 ? `${n} غرف` : `${n} غرفة`);
