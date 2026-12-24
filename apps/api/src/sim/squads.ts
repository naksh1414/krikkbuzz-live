// Fictional squads (no real people). Every squad shares one role/batting pattern, so only names, code and captain vary.
export type Role = 'batter' | 'bowler' | 'all-rounder' | 'wicketkeeper';
export type Player = { order: number; name: string; role: Role; captain: boolean };
export type Side = { batters: string[]; bowlers: string[] }; // bowlers: the 5 who rotate, one over each
export type Teams = { a: Side; b: Side };

const ROLES: Role[] = ['batter', 'batter', 'batter', 'wicketkeeper', 'all-rounder', 'batter', 'all-rounder', 'bowler', 'bowler', 'bowler', 'bowler'];

const TEAMS: Record<string, { code: string; captain: number; names: string[] }> = {
  India: { code: 'IND', captain: 2, names: ['Arjun Verma', 'Kabir Nair', 'Rohan Deshmukh', 'Ishaan Pillai', 'Vikram Sethi', 'Dev Malhotra', 'Karan Bhatt', 'Aman Chauhan', 'Tarun Rao', 'Nikhil Joshi', 'Sameer Iyengar'] },
  Australia: { code: 'AUS', captain: 1, names: ['Tom Hadley', 'Jack Whitlock', 'Ryan Calder', 'Ben Morrow', 'Luke Fenwick', 'Cam Prescott', 'Josh Harlan', 'Mitch Dunmore', 'Sam Corrigan', 'Will Tarrant', 'Nate Bellamy'] },
  England: { code: 'ENG', captain: 3, names: ['Harry Ashworth', 'Oliver Penrose', 'Jamie Thornley', 'Callum Rudge', 'Ed Marlowe', 'Will Hartnell', 'Sam Fairbrother', 'Matt Kerslake', 'Josh Pelham', 'Luke Wetherby', 'Ollie Dunstan'] },
  'South Africa': { code: 'RSA', captain: 0, names: ['Pieter Brandt', 'Johan Meiring', 'Ruan Steyl', 'Dewald Kruger', 'Wiaan Botes', 'Hennie Roux', 'Jaco Venter', 'Kagiso Zulu', 'Thabo Mokoena', 'Lwazi Dlamini', 'Siya Ndlovu'] },
  Pakistan: { code: 'PAK', captain: 4, names: ['Hamza Qureshi', 'Zain Abbasi', 'Faizan Malik', 'Saad Hashmi', 'Taimur Rana', 'Danish Yousaf', 'Bilal Chaudhry', 'Hasnain Ghauri', 'Waqar Lodhi', 'Uzair Mirza', 'Furqan Sheikh'] },
  'New Zealand': { code: 'NZL', captain: 1, names: ['Finn Aldridge', 'Tane Rawiri', 'Hamish Dunlop', 'Blair Kingsley', 'Rhys Cotterill', 'Callan Mercer', 'Jed Stoddart', 'Kyle Tuhoe', 'Troy Marsden', 'Ewan Gilchrist', 'Nikau Parata'] },
  'Sri Lanka': { code: 'SRI', captain: 3, names: ['Dilan Perera', 'Kasun Wickrama', 'Nuwan Gunasekara', 'Sanjaya Dias', 'Tharindu Madushan', 'Ravindu Senanayake', 'Chamod Jayawardene', 'Lahiru Ekanayake', 'Pasindu Rathnayake', 'Isuru Kodikara', 'Dhanuka Amarasinghe'] },
};

export const NATIONS = Object.keys(TEAMS);
export const teamCode = (team: string): string => TEAMS[team]!.code;

export const squad = (team: string): Player[] =>
  TEAMS[team]!.names.map((name, i) => ({ order: i + 1, name, role: ROLES[i]!, captain: i === TEAMS[team]!.captain }));

const sideOf = (team: string): Side => {
  const s = squad(team);
  return { batters: s.map((p) => p.name), bowlers: s.filter((p) => p.role === 'bowler' || p.role === 'all-rounder').slice(0, 5).map((p) => p.name) };
};

// team a bats first
export const teamsOf = (a: string, b: string): Teams => ({ a: sideOf(a), b: sideOf(b) });

// shared lineup the simulator used before squads existed; still drives any balls already stored with those names
const OLD_A = ['Rohit', 'Gill', 'Kohli', 'Iyer', 'Pant', 'Hardik', 'Jadeja', 'Axar', 'Shami', 'Bumrah', 'Siraj'];
const OLD_B = ['Babar', 'Rizwan', 'Fakhar', 'Shadab', 'Iftikhar', 'Asif', 'Nawaz', 'Shaheen', 'Naseem', 'Rauf', 'Wasim'];
const old = (l: string[]): Side => ({ batters: l, bowlers: [10, 9, 8, 7, 6].map((i) => l[i]!) });
export const LEGACY: Teams = { a: old(OLD_A), b: old(OLD_B) };
