export const SOURCE_COLORS = ['#243CA8', '#54B4D8', '#665AC6', '#B484F0', '#48A2C0', '#366CD8', '#8AA8E4', '#72C0DE'];
const BY_NAME = { 'ground water': SOURCE_COLORS[0], 'seawater / desalinated': SOURCE_COLORS[1], 'third-party water': SOURCE_COLORS[2], 'surface water': SOURCE_COLORS[3] };

export const sourceColor = (name, index = 0) => BY_NAME[String(name).toLowerCase()] || SOURCE_COLORS[(index + 4) % SOURCE_COLORS.length];

export const WATER_COLORS = { withdrawn: '#366CD8', consumed: '#665AC6', discharged: '#48A2C0', recycled: '#489672', treated: '#48A2C0', untreated: '#D2544E' };
