// Multiple-choice packs for Fastest Finger and Last One Standing.
// Server-only: answers must never be imported by browser code.
// Format: question, correct answer, three wrong answers.

export type QuizItem = { q: string; a: string; w: [string, string, string]; pack: string };

const P = (pack: string, rows: [string, string, string, string, string][]): QuizItem[] =>
  rows.map(([q, a, w1, w2, w3]) => ({ q, a, w: [w1, w2, w3], pack }));

export const QUIZ: QuizItem[] = [
  ...P('diwali', [
    ['Diwali is popularly known as the festival of…', 'Lights', 'Colours', 'Harvest', 'Kites'],
    ['Which goddess is worshipped on Diwali night for wealth and prosperity?', 'Lakshmi', 'Saraswati', 'Durga', 'Parvati'],
    ['Diwali marks Lord Rama’s return to which city?', 'Ayodhya', 'Mathura', 'Varanasi', 'Ujjain'],
    ['How many years did Lord Rama spend in exile?', '14', '12', '10', '7'],
    ['What are the small clay oil lamps lit on Diwali called?', 'Diyas', 'Torans', 'Kalash', 'Thalis'],
    ['Colourful patterns drawn at the entrance during Diwali are called…', 'Rangoli', 'Mehendi', 'Toran', 'Pichwai'],
    ['On which day, two days before Diwali, do people traditionally buy gold or utensils?', 'Dhanteras', 'Bhai Dooj', 'Govardhan Puja', 'Karva Chauth'],
    ['Which sibling festival is celebrated two days after Diwali?', 'Bhai Dooj', 'Raksha Bandhan', 'Karva Chauth', 'Dussehra'],
    ['Sikhs mark which occasion on Diwali, celebrating Guru Hargobind’s release?', 'Bandi Chhor Divas', 'Baisakhi', 'Lohri', 'Hola Mohalla'],
    ['In West Bengal, which goddess is widely worshipped on Diwali night?', 'Kali', 'Saraswati', 'Annapurna', 'Gauri'],
    ['Lord Ganesha’s favourite sweet is said to be…', 'Modak', 'Jalebi', 'Peda', 'Barfi'],
    ['Onam is chiefly celebrated in which state?', 'Kerala', 'Tamil Nadu', 'Karnataka', 'Goa'],
    ['Pongal is a harvest festival from which state?', 'Tamil Nadu', 'Kerala', 'Odisha', 'Gujarat'],
    ['Bihu is the major festival of which state?', 'Assam', 'Manipur', 'Bihar', 'Sikkim'],
    ['The bonfire festival of Lohri is most associated with…', 'Punjab', 'Rajasthan', 'Bengal', 'Kerala'],
    ['Which dance with sticks is performed during Navratri in Gujarat?', 'Dandiya Raas', 'Bhangra', 'Lavani', 'Bihu'],
    ['Gujarat’s kite festival in January is called…', 'Uttarayan', 'Lohri', 'Pongal', 'Ugadi'],
    ['Durga Puja is the biggest festival of which state?', 'West Bengal', 'Gujarat', 'Punjab', 'Goa'],
  ]),
  ...P('bollywood', [
    ['Who directed Sholay (1975)?', 'Ramesh Sippy', 'Yash Chopra', 'Manmohan Desai', 'Prakash Mehra'],
    ['“Naatu Naatu”, which won the Oscar for Best Original Song, is from…', 'RRR', 'Baahubali 2', 'Pushpa', 'KGF: Chapter 2'],
    ['“Mogambo khush hua!” is a line from…', 'Mr. India', 'Shaan', 'Karma', 'Tezaab'],
    ['Who played Rancho in 3 Idiots?', 'Aamir Khan', 'R. Madhavan', 'Sharman Joshi', 'Shah Rukh Khan'],
    ['Who composed the music for Slumdog Millionaire?', 'A. R. Rahman', 'Pritam', 'Amit Trivedi', 'Vishal–Shekhar'],
    ['Dilwale Dulhania Le Jayenge released in which year?', '1995', '1993', '1997', '1999'],
    ['In The Lion King, what is Simba’s father called?', 'Mufasa', 'Scar', 'Rafiki', 'Zazu'],
    ['Which school does Harry Potter attend?', 'Hogwarts', 'Durmstrang', 'Beauxbatons', 'Ilvermorny'],
    ['Who played Iron Man in the Marvel films?', 'Robert Downey Jr.', 'Chris Evans', 'Chris Hemsworth', 'Mark Ruffalo'],
    ['“I’m the king of the world!” is shouted in which film?', 'Titanic', 'Avatar', 'Gladiator', 'The Great Gatsby'],
    ['The climax of Lagaan is a match of which sport?', 'Cricket', 'Hockey', 'Kabaddi', 'Football'],
    ['Which actor is popularly called “King Khan”?', 'Shah Rukh Khan', 'Salman Khan', 'Aamir Khan', 'Saif Ali Khan'],
    ['Who played Bajirao in Bajirao Mastani?', 'Ranveer Singh', 'Ranbir Kapoor', 'Hrithik Roshan', 'Shahid Kapoor'],
    ['Who directed the Baahubali films?', 'S. S. Rajamouli', 'Shankar', 'Mani Ratnam', 'Prashanth Neel'],
    ['In Finding Nemo, what kind of fish is Nemo?', 'Clownfish', 'Blue tang', 'Angelfish', 'Pufferfish'],
    ['Who played Rani in Queen (2014)?', 'Kangana Ranaut', 'Vidya Balan', 'Alia Bhatt', 'Taapsee Pannu'],
    ['Which film asks “Why did Kattappa kill Baahubali?” at its end?', 'Baahubali: The Beginning', 'Baahubali 2', 'Magadheera', 'RRR'],
    ['What is the name of the toy cowboy in Toy Story?', 'Woody', 'Buzz', 'Jessie', 'Rex'],
  ]),
  ...P('cricket', [
    ['How many players does each side field in cricket?', '11', '10', '12', '9'],
    ['India won its first Cricket World Cup in which year?', '1983', '1987', '1975', '2011'],
    ['Who captained India to the 2011 World Cup title?', 'MS Dhoni', 'Sourav Ganguly', 'Virat Kohli', 'Rahul Dravid'],
    ['How many international centuries did Sachin Tendulkar score?', '100', '99', '101', '94'],
    ['How many legal balls are in a standard over?', '6', '5', '8', '4'],
    ['Which team won the 2023 men’s ODI World Cup?', 'Australia', 'India', 'England', 'New Zealand'],
    ['India won the 2024 men’s T20 World Cup by beating whom in the final?', 'South Africa', 'Australia', 'England', 'Pakistan'],
    ['Neeraj Chopra won Olympic gold in 2021 in which event?', 'Javelin throw', 'Shot put', 'Discus throw', 'Long jump'],
    ['Which Indian won badminton silver at the 2016 Rio Olympics?', 'P. V. Sindhu', 'Saina Nehwal', 'Jwala Gutta', 'Ashwini Ponnappa'],
    ['The world’s largest cricket stadium is in which city?', 'Ahmedabad', 'Kolkata', 'Melbourne', 'Mumbai'],
    ['How many rings are on the Olympic flag?', '5', '4', '6', '7'],
    ['In tennis, a score of zero is called…', 'Love', 'Nil', 'Duck', 'Blank'],
    ['A batter dismissed without scoring is out for a…', 'Duck', 'Love', 'Blank', 'Golden egg'],
    ['Which Indian cricketer is nicknamed “The Wall”?', 'Rahul Dravid', 'VVS Laxman', 'Anil Kumble', 'Sunil Gavaskar'],
    ['Milkha Singh was famously known as…', 'The Flying Sikh', 'The Iron Man', 'The Bullet', 'The Cheetah'],
    ['In chess, which piece moves only diagonally?', 'Bishop', 'Rook', 'Knight', 'King'],
    ['The Indian Premier League began in which year?', '2008', '2006', '2010', '2011'],
    ['Who won India’s first individual Olympic gold medal?', 'Abhinav Bindra', 'Neeraj Chopra', 'Leander Paes', 'Rajyavardhan Rathore'],
  ]),
  ...P('world', [
    ['What is the capital of Australia?', 'Canberra', 'Sydney', 'Melbourne', 'Perth'],
    ['Which is the largest planet in our solar system?', 'Jupiter', 'Saturn', 'Neptune', 'Earth'],
    ['Which planet is known as the Red Planet?', 'Mars', 'Venus', 'Mercury', 'Jupiter'],
    ['What is the chemical symbol for gold?', 'Au', 'Ag', 'Gd', 'Go'],
    ['What is the tallest mountain above sea level?', 'Mount Everest', 'K2', 'Kangchenjunga', 'Mount Kilimanjaro'],
    ['Which country gifted the Statue of Liberty to the USA?', 'France', 'United Kingdom', 'Italy', 'Spain'],
    ['What is the currency of Japan?', 'Yen', 'Won', 'Yuan', 'Ringgit'],
    ['Which is the largest ocean?', 'Pacific', 'Atlantic', 'Indian', 'Arctic'],
    ['Who painted the Mona Lisa?', 'Leonardo da Vinci', 'Michelangelo', 'Raphael', 'Vincent van Gogh'],
    ['How many bones are in an adult human body?', '206', '196', '216', '186'],
    ['Which gas do plants absorb from the air for photosynthesis?', 'Carbon dioxide', 'Oxygen', 'Nitrogen', 'Hydrogen'],
    ['The Great Barrier Reef lies off the coast of…', 'Australia', 'Indonesia', 'Philippines', 'Brazil'],
    ['Which city is nicknamed “The Big Apple”?', 'New York', 'Los Angeles', 'Chicago', 'London'],
    ['What is India’s national animal?', 'Tiger', 'Lion', 'Elephant', 'Peacock'],
    ['Light travels at roughly how many kilometres per second?', '300,000', '30,000', '3,000,000', '3,000'],
    ['Which is the smallest continent by area?', 'Australia', 'Europe', 'Antarctica', 'South America'],
    ['What is the hardest natural substance?', 'Diamond', 'Quartz', 'Granite', 'Titanium'],
    ['Which language has the most native speakers in the world?', 'Mandarin Chinese', 'English', 'Hindi', 'Spanish'],
  ]),
  ...P('food', [
    ['What is the main ingredient of guacamole?', 'Avocado', 'Peas', 'Cucumber', 'Spinach'],
    ['Which is the most expensive spice by weight?', 'Saffron', 'Cardamom', 'Vanilla', 'Cinnamon'],
    ['Paneer is made from…', 'Milk', 'Soybeans', 'Chickpeas', 'Rice'],
    ['Sushi comes from which country?', 'Japan', 'China', 'Korea', 'Thailand'],
    ['Hummus is mainly made from…', 'Chickpeas', 'Lentils', 'Peanuts', 'Kidney beans'],
    ['Darjeeling is world-famous for its…', 'Tea', 'Coffee', 'Oranges', 'Spices'],
    ['Which fruit is called the “king of fruits” in India?', 'Mango', 'Jackfruit', 'Banana', 'Litchi'],
    ['Pav bhaji originated in which city?', 'Mumbai', 'Delhi', 'Ahmedabad', 'Pune'],
    ['Mysore Pak is a sweet from which state?', 'Karnataka', 'Tamil Nadu', 'Kerala', 'Andhra Pradesh'],
    ['Marzipan is made mainly from which nut?', 'Almond', 'Cashew', 'Walnut', 'Pistachio'],
    ['Kimchi is a traditional dish from…', 'Korea', 'Japan', 'Vietnam', 'Thailand'],
    ['Tofu is made from…', 'Soybeans', 'Rice', 'Wheat', 'Corn'],
    ['Which compound gives turmeric its yellow colour?', 'Curcumin', 'Capsaicin', 'Carotene', 'Chlorophyll'],
    ['The word “chai” literally means…', 'Tea', 'Milk', 'Spice', 'Sweet'],
    ['Wasabi is usually served with…', 'Sushi', 'Pizza', 'Tacos', 'Pasta'],
    ['Which country is pizza most associated with?', 'Italy', 'Greece', 'France', 'Spain'],
    ['Which chilli made headlines as one of the world’s hottest, from Northeast India?', 'Bhut jolokia', 'Kashmiri chilli', 'Byadgi chilli', 'Guntur chilli'],
    ['The croissant is most associated with which country?', 'France', 'Germany', 'Belgium', 'Portugal'],
  ]),
];

/**
 * Parses host-written questions: "Question | correct | wrong | wrong | wrong".
 * Lines with fewer than two options are ignored.
 */
export function parseCustomQuiz(text: string): QuizItem[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.split('|').map((s) => s.trim()).filter(Boolean))
    .filter((parts) => parts.length >= 3 && parts.length <= 5 && parts.every((p) => p.length <= 160))
    .map(([q, a, ...w]) => ({ q: q!, a: a!, w: [w[0] ?? '', w[1] ?? '', w[2] ?? ''] as [string, string, string], pack: 'custom' }));
}
