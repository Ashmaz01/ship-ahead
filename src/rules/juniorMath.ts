import type {Difficulty,QuestionType} from './config';
import type {Question} from './questions';
import {pick,randInt,shuffle,type Rng} from './rng';

type Task = [prompt:string,answer:number];
const round=(n:number)=>Math.round(n*100)/100;

export function juniorMath(rng:Rng,type:QuestionType,d:Difficulty):Question {
  const a=randInt(rng,2,12), b=randInt(rng,2,9);
  const n=pick(rng,[3,4,5,6,8,9,10,12]);
  const tenth=randInt(rng,1,8);
  if(type==='mcq' && rng()<0.25){
    const algebra:Record<Difficulty,[string,string[]][]> = {
      easy:[
        [`Collect like terms: ${a+b}x + 4y − ${b}x + 5y.`,[`${a}x + 9y`,`${a}x + y`,`${a+2*b}x + 9y`,`${a}x + 20y`]],
        [`Given y = ${b}x + ${a}, make x the subject.`,[`(y − ${a}) / ${b}`,`(y + ${a}) / ${b}`,`${b}y − ${a}`,`y / ${b} + ${a}`]]],
      medium:[
        [`Expand (${a}x + ${b})(x + 2).`,[`${a}x² + ${2*a+b}x + ${2*b}`,`${a}x² + ${2*a+b}x + ${b}`,`${a}x² + ${a+b}x + ${2*b}`,`${a}x² + ${2*a+b}x − ${2*b}`]],
        [`For 2y = −${2*a}x + ${2*b}, select (gradient, y-intercept).`,[`(−${a}, ${b})`,`(${a}, ${b})`,`(−${2*a}, ${b})`,`(−${a}, ${2*b})`]]],
      hard:[
        [`A rectangle has area 2x² + ${2*a+b}x + ${a*b} and length 2x + ${b}. Which expression gives its perimeter?`,[`6x + ${2*(a+b)}`,`3x + ${a+b}`,`6x + ${a+b}`,`4x + ${2*(a+b)}`]],
        [`Which equation is parallel to 3x + 2y = 12 and passes through (−${2*a}, ${b})?`,[`3x + 2y = ${2*b-6*a}`,`3x + 2y = ${2*b+6*a}`,`2x + 3y = ${3*b-4*a}`,`3x − 2y = ${-6*a-2*b}`]]]
    };
    const [prompt,options]=pick(rng,algebra[d]);
    const choices=shuffle(rng,options);
    return {band:'form13',subject:'math',type,difficulty:d,id:'junior/mcq/'+prompt,prompt,choices,answerIndex:choices.indexOf(options[0])};
  }
  const tasks:Record<Difficulty,Task[]> = {
    easy:[
      [`A lift starts on floor −${a}, rises ${a+b} floors and drops 2. Which floor is it on?`,b-2],
      [`Cut ropes of lengths ${3*a} m and ${4*a} m into equal pieces with no waste. What is the greatest possible piece length?`,a],
      [`Evaluate √${a*a} + ${b}³.`,a+b**3],
      [`After collecting like terms in ${a+b}x + 4y − ${b}x, what coefficient multiplies x?`,a],
      [`A locker code x satisfies 3x − ${b} = ${3*a-b}. Find x.`,a],
      [`A buoy is halfway between A(−${a}, 2) and B(${a+2*b}, 8). Find its x-coordinate.`,b],
      [`A fair spinner has 20 equal sectors. Exactly ${a} are blue. Give the chance of blue as a percentage.`,5*a],
      [`Simplify m^${a} × m^${b} ÷ m². What exponent remains?`,a+b-2],
      [`Write ${(a+10)*10000} in standard form c × 10⁵. Find c.`,(a+10)/10],
      [`A ramp rises ${3*a} m along a slope of ${5*a} m. Give the sine of its incline as a decimal.`,0.6]
    ],
    medium:[
      [`Red and blue flags are packed in the ratio ${a} to ${b}. A box holds ${3*a} red flags. How many flags altogether?`,3*(a+b)],
      [`A sensor uses 3p² − 5q + 7 with p = ${a} and q = −${b}. Find its reading.`,3*a*a+5*b+7],
      [`Solve (2x − ${b}) ÷ 3 = ${2*a+b}.`,3*a+2*b],
      [`Expand (2x + ${a})(x − ${b}) + 5x. What is the coefficient of x?`,a-2*b+5],
      [`A regular ${n}-sided harbour platform has equal interior angles. How many degrees is each?`,180-360/n],
      [`A circular track has diameter ${7*a} m. How far in metres is two laps? Use π = 22/7.`,44*a],
      [`Five readings average ${a+b}. Four readings are ${a}, ${a+2*b}, ${a+b+2} and ${a+b-1}. Find the missing reading.`,a+b-1],
      [`A tangent from Q touches a circular tank at P. Radius OP is ${3*a} m and PQ is ${4*a} m. Find OQ in metres.`,5*a],
      [`On the line 2y = −${2*b}x + ${2*a}, how much does y change when x increases by 3? Include the sign.`,-3*b],
      [`Add ${a} × 10⁵ and ${b} × 10⁴. Give the result in thousands.`,100*a+10*b]
    ],
    hard:[
      [`A lift starts on floor ${a}, rises ${b}, drops ${a+b+2} and rises ${a+3}. Each floor is 3.5 m high. How far above ground does it finish, in metres?`,3.5*(a+1)],
      [`Three books and two pens cost RM${5*a+3*b}. A book costs RM${b} more than a pen. What do two books and five pens cost in ringgit?`,7*a+2*b],
      [`A plot is ${4*a} m by ${3*b} m. A right triangular pond has base ${2*a} m and height ${b} m. At RM12.50 per m², what does grass for the remaining plot cost?`,137.5*a*b],
      [`A ${5*a} m ladder rests ${3*a} m from a wall. Its top slides down ${a} m. How far from the wall is its foot now, in metres?`,4*a],
      [`A square courtyard has side ${14*a} m. A quarter-circle of radius ${7*a} m is planted inside each corner. Find the unplanted area in m². Use π = 22/7.`,42*a*a],
      [`A tank measuring 14 × 11 × ${2*a} cm is full. Its water is poured into a cylinder of radius 7 cm. How high is the water in cm? Use π = 22/7.`,2*a],
      [`A line of slope ${b} passes through (${a}, −${3*b}). At which x-coordinate does it cross the horizontal axis?`,a+3],
      [`Rewrite both sides with base 2 to solve 4^(2x) ÷ 8^(x − 1) = 2^${a+3}. Find x.`,a],
      [`A town has ${(a+10)*10000} residents. It grows by ${b}% in one year. How many residents are there at the end?`,(a+10)*100*(100+b)],
      [`For 3 years a crew pays flat interest of 6% per year on RM${1000*a} and earns simple dividends of 4% per year on RM${500*a}. By how many ringgit does interest exceed dividends?`,120*a],
      [`At two points ${10*a} m apart on level ground the tangents of the elevation angles to a tower are 0.5 and 0.75. Walking straight towards its base, what tower height fits both observations, in metres?`,15*a],
      [`A line parallel to 3x + 2y = 12 passes through (−${2*a}, ${b}). What is its y-intercept?`,b-3*a]
    ]
  };
  const sequences:Record<Difficulty,Task[]> = {
    easy:[
      [`Continue the falling tide readings: ${a+3*b}, ${a+2*b}, ${a+b}, __.`,a],
      [`A radio doubles its pulses: ${a}, ${2*a}, ${4*a}, __.`,8*a],
      [`Every second flag is blue. Blue flags carry ${a}, ${a+b}, ${a+2*b}. Which number is on the fifth blue flag?`,a+4*b],
      [`An odometer advances by 0.${tenth} km each tick. It reads ${a} km. What does it read after five ticks?`,a+tenth/2]
    ],
    medium:[
      [`The gaps grow by 2 each time: ${a}, ${a+b}, ${a+2*b+2}, ${a+3*b+6}, __.`,a+4*b+12],
      [`Two trails alternate: ${a}, ${a+30}, ${a+b}, ${a+29}, ${a+2*b}, __. The second trail decreases by one. Fill the gap.`,a+28],
      [`A counter triples then subtracts ${b} each round. Starting at ${a+b}, what is its third reading?`,9*a+5*b],
      [`A stack has ${a} crates in row one, then ${b} more in each new row. How many crates fill its first four rows altogether?`,4*a+6*b]
    ],
    hard:[
      [`A quadratic sequence starts ${a}, ${a+b+1}, ${a+2*b+4}, ${a+3*b+9}. Find its eighth term.`,a+7*b+49],
      [`Each stage retains half the previous supply and adds ${b} units. Start with ${8*a} units. What remains after two stages?`,2*a+1.5*b],
      [`Row n contains n² + ${b} lamps. How many lamps are needed for rows ${a} and ${a+1} together?`,a*a+(a+1)**2+2*b],
      [`A crew saves RM${a} on day one and doubles its deposit daily. How much has it deposited by the end of day five?`,31*a]
    ]
  };
  const [prompt,raw]=pick(rng,type==='pattern'?sequences[d]:tasks[d]);
  const value=round(raw);
  const q:Question={id:'junior/'+type+'/'+prompt,band:'form13',type,difficulty:d,subject:'math',prompt};
  if(type==='mcq'){
    q.choices=shuffle(rng,[value,round(value+b),round(value-b),round(value+1)]).map(String);
    q.answerIndex=q.choices.indexOf(String(value));
  }else q.answers=[String(value)];
  return q;
}
