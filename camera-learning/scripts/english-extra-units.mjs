// Original unit-specific semantic cards; vocabulary and patterns remain pending SGK 2026 review.
// Each row is a distinct fact, not a randomized name or scene.
const units={};
function unit(id,q,ask,reply,lines){
 const rows=lines.trim().split('\n').map(line=>line.split('|'));
 if(rows.length<8||rows.some(row=>row.length!==2||!row.every(Boolean)))throw Error(`EN_UNIT_DATA: ${id}`);
 units[id]={q,ask,rows,say:(n,v)=>n==='I'?reply.replace('@',v):`${n} says, “${reply.replace('@',v)}”`};
}
unit('en-g3-u01','Which greeting or reply?','What would you say?','@',`Hello!|Greet a friend when you arrive.
Goodbye!|Say something when you leave.
Good morning!|Greet your teacher before lunch.
Good afternoon!|Greet a friend after lunch.
Good evening!|Greet someone when the sun has set.
Good night!|Say something before going to sleep.
I'm fine, thank you.|A friend asks how you are and you feel well.
Nice to meet you.|You meet a new friend for the first time.`);
unit('en-g3-u02','Which age?','How old are you?','I am @ years old.',`six|You have six candles on your cake.
seven|You have seven candles on your cake.
eight|You have eight candles on your cake.
nine|You have nine candles on your cake.
ten|You have ten candles on your cake.
three|You have three candles on your cake.
four|You have four candles on your cake.
five|You have five candles on your cake.`);
unit('en-g3-u03','Who is this?','Tell me about the person.','This is @.',`my friend|We play together after school.
my classmate|We are in the same class.
my teacher|This person teaches me at school.
my sister|She is my parents' daughter, not me.
my brother|He is my parents' son, not me.
my mother|She is my mum.
my father|He is my dad.
my grandmother|She is my mother's mother.`);
unit('en-g3-u07','Which classroom instruction?','What should the teacher say?','@.',`Stand up|Get out of your chair.
Sit down|Take a seat.
Open your book|Get your book ready to read.
Close your book|Put the covers of your book together.
Listen|Pay attention to the sound.
Look at the board|Turn your eyes to the board.
Raise your hand|Put your hand up to answer.
Be quiet|Stop making noise.`);
unit('en-g3-u11','Who in the family?','Who is this?','This is my @.',`father|He is my dad.
mother|She is my mum.
brother|He is my parents' other son.
sister|She is my parents' other daughter.
grandfather|He is my father's father.
grandmother|She is my father's mother.
uncle|He is my mother's brother.
aunt|She is my father's sister.`);
unit('en-g3-u14','Which bedroom thing?','What is in your bedroom?','There is @ in my bedroom.',`a bed|I sleep on it.
a chair|I sit on it.
a lamp|It gives light at night.
a desk|I do homework at it.
a wardrobe|I hang my clothes in it.
a pillow|I rest my head on it.
a blanket|It keeps me warm in bed.
a clock|It tells me the time.`);
unit('en-g3-u16','Which pet?','Do you have a pet?','I have @.',`a dog|It barks.
a cat|It meows.
a rabbit|It has long ears and hops.
a parrot|It is a colourful bird that can copy words.
a goldfish|It swims in a small fish tank and is orange.
a hamster|It is a small pet that runs on a wheel.
a turtle|It has a hard shell and walks slowly.
a guinea pig|It is a small furry pet that squeaks and eats hay.`);
unit('en-g3-u17','Which toy?','What toy do you have?','I have @.',`a kite|It flies in the wind on a string.
a doll|It looks like a little person.
a robot|It looks like a machine that can move.
a ball|It is round and you can bounce it.
a toy car|It has four little wheels and looks like a car.
a teddy bear|It is a soft toy shaped like a bear.
a puzzle|You put pieces together to make a picture.
a yo-yo|It goes up and down on a string.`);
unit('en-g3-u19','Which outdoor activity?','What are you doing?','I am @.',`cycling|Riding a bike.
skating|Moving on skates.
skipping|Jumping over a rope.
running|Moving quickly on foot.
walking|Moving slowly on foot.
flying a kite|Holding a string attached to a kite in the sky.
playing football|Kicking a ball towards a goal.
playing badminton|Hitting a shuttlecock over a net.`);
unit('en-g3-u20','Which zoo animal?','What can you see?','I can see @.',`an elephant|It has a long trunk.
a giraffe|It has a very long neck.
a monkey|It climbs trees and has hands like ours.
a tiger|It is a big cat with stripes.
a lion|The male has a mane.
a zebra|It looks like a horse with black and white stripes.
a crocodile|It has a long scaly body and lives near water.
a panda|It is a black and white bear that eats bamboo.`);
unit('en-g4-u01','Which country?','Where are you from?',"I'm from @.",`Viet Nam|My capital city is Ha Noi.
Japan|My capital city is Tokyo.
Australia|My capital city is Canberra.
Thailand|My capital city is Bangkok.
China|My capital city is Beijing.
Malaysia|My capital city is Kuala Lumpur.
Singapore|My country is an island city-state south of Malaysia.
Canada|My capital city is Ottawa.`);
unit('en-g4-u02','Which daily activity?','What do you do at that time?','I @.',`get up|Leave my bed in the morning.
have breakfast|Eat my first meal of the day.
go to school|Travel to my school for lessons.
have lunch|Eat my midday meal.
go home|Return to my house after school.
do homework|Complete the work my teacher gives me to do at home.
have dinner|Eat my evening meal.
go to bed|Lie down to sleep at night.`);
unit('en-g4-u03','Which day?','What day is it today?',"It's @.",`Monday|The day after Sunday.
Tuesday|The day after Monday.
Wednesday|The day after Tuesday.
Thursday|The day after Wednesday.
Friday|The day after Thursday.
Saturday|The day after Friday.
Sunday|The day after Saturday.
Monday morning|The first morning of a school week that starts on Monday.`);
// Seven days only: eighth row is a real time-of-week phrase, not a fictitious day.
units['en-g4-u03'].q='Which day or time?';units['en-g4-u03'].ask='When is it?';
unit('en-g4-u04','Which month?','When is your birthday?',"It's in @.",`January|The first month of the year.
February|The second month of the year.
March|The third month of the year.
April|The fourth month of the year.
May|The fifth month of the year.
June|The sixth month of the year.
July|The seventh month of the year.
August|The eighth month of the year.
September|The ninth month of the year.
October|The tenth month of the year.
November|The eleventh month of the year.
December|The twelfth month of the year.`);
unit('en-g4-u07','Which subject?','What subject do you have today?','I have @ today.',`Maths|We practise numbers and calculations.
English|We learn English words and sentences.
Music|We practise singing and melodies.
Art|We draw and paint pictures.
PE|We practise physical exercise and sports.
Vietnamese|We read and write in Vietnamese.
Science|We learn about plants, animals and materials.
IT|We learn how to use computers.`);
unit('en-g4-u09','Which sports day activity?','What do you do on sports day?','I @ on sports day.',`run a race|Try to reach the finish line first on foot.
play football|Kick a ball into a goal.
play badminton|Hit a shuttlecock across a net.
play basketball|Throw a ball through a hoop.
play table tennis|Hit a small ball across a table.
do the long jump|Try to jump as far forward as possible.
skip rope|Jump over a turning rope.
cheer for my team|Clap and shout to support my teammates.`);
unit('en-g4-u10','Which summer place?','Where were you last summer?','I was @ last summer.',`at the beach|Played on the sand near the sea.
in the mountains|Walked on high hills.
in the countryside|Saw fields and farms far from the city.
in the city|Saw tall buildings and busy streets.
at the lake|Sat beside a large area of fresh water.
on an island|Stayed on land surrounded by water.
in the forest|Walked among many trees.
at home|Stayed in my own house.`);
unit('en-g4-u11','Which type of place?','Where do you live?','I live @.',`on a street|My house is on a named road in town with shops.
on a road|My house is beside a route linking two towns.
in a village|My home is in a small rural community.
in a city|My home is in a large urban area.
in a town|My home is in a community smaller than a city but bigger than a village.
on an island|Water surrounds the land where I live.
near a river|My home is close to flowing water.
near a park|My home is close to a public green space.`);
unit('en-g4-u13','Which appearance?','What does your friend look like?','My friend @.',`is tall|Is much higher than most children the same age.
is short|Is lower in height than most children the same age.
has long hair|Hair reaches the middle of the back.
has short hair|Hair ends above the ears.
has curly hair|Hair grows in curls.
has straight hair|Hair has no curls.
has brown eyes|The colour of the eyes is brown.
wears glasses|Uses spectacles to see clearly.`);
unit('en-g4-u18','Which thing to buy?','What would you like?',"I'd like @, please.",`a T-shirt|A top with short sleeves and no buttons.
a skirt|A garment that hangs from the waist and has no separate legs.
a pair of trousers|A garment covering each leg separately down to the ankles.
a dress|A one-piece garment with a top and a skirt.
a pair of shorts|A garment with two short legs.
a jacket|A garment worn over a shirt for warmth.
a hat|Something you wear on your head.
a pair of shoes|Something you wear on your feet outdoors.`);
unit('en-g4-u20','Which camping activity?','What are you doing?',"I'm @.",`putting up a tent|Making a shelter to sleep in.
lighting a campfire|Starting a fire in a safe outdoor fire ring with an adult.
ty­ing a rope|Making a knot in a piece of rope.
collecting leaves|Gathering fallen leaves.
singing a song|Making music with my voice.
telling a story|Sharing a tale with friends.
taking photos|Using a camera to make pictures.
packing a bag|Putting my things into a bag.`.replace('ty\u00ading','tying'));
unit('en-g5-u01','Which personal interest?','What is your hobby?','My hobby is @.',`reading books|I enjoy stories and information on pages.
collecting stamps|I keep small pieces of paper used for postage.
drawing pictures|I make pictures with a pencil.
playing chess|I move kings and queens on a board.
playing the piano|I make music by pressing keys.
cycling|I ride a bicycle for fun.
growing flowers|I plant and care for flowering plants.
taking photos|I make pictures using a camera.`);
unit('en-g5-u02','Which home?','Where do you live?','I live @.',`in a flat|My home is one unit inside a building with several homes.
in a house|My home is a separate building for my family.
on a farm|My home is where people grow crops and raise animals.
in a village|My home is in a small rural community.
in a city|My home is in a large urban area.
on an island|My home is on land surrounded by water.
near a lake|My home is beside a large area of still water.
in the mountains|My home is in an area of high hills.`);
unit('en-g5-u06','Which place at school?','Where is it?','It is @.',`in the art room|It is where pupils paint and draw pictures.
in the canteen|It is where pupils buy and eat lunch.
in the library|It is where pupils borrow books.
in the computer room|It is where pupils use computers for lessons.
in the music room|It is where pupils practise instruments.
in the gym|It is where pupils exercise indoors.
in the science lab|It is where pupils do supervised experiments.
in the playground|It is outside where pupils play at break time.`);
unit('en-g5-u08','Which classroom storage place?','Where is your notebook?','It is @.',`on the bookshelf|It rests on a shelf used for books.
on the noticeboard|It is pinned to the board used for announcements.
in the drawer|It is inside a sliding compartment in a desk.
in the school bag|It is inside the bag I carry to school.
under the desk|It is below the table where I write.
on the chair|It is resting on the seat.
inside the cupboard|It is behind the doors of a storage cabinet.
on the teacher's table|It is on the table used by the teacher.`);
unit('en-g5-u11','Which family trip activity?','What did your family do?','We @.',`collected seashells|Picked up empty shells on the beach.
rode in a boat|Travelled on water in a small vessel.
played on the beach|Had fun on the sand beside the sea.
visited a museum|Saw historical objects on display.
went fishing|Tried to catch fish with a rod.
had a picnic|Ate a meal outdoors on a blanket.
took photos|Used a camera to capture memories.
visited grandparents|Went to see our parents' parents.`);
unit('en-g5-u13','Which special-day activity?','What will you do on the special day?','We will @.',`carry a lantern|Hold a light during the Mid-Autumn Festival.
eat moon cakes|Enjoy round pastries for the Mid-Autumn Festival.
watch a lion dance|Watch performers wearing a lion costume.
make a birthday card|Create a greeting card for someone's birthday.
give flowers|Present fresh blossoms as a gift.
blow out candles|Put out the flames on a birthday cake.
decorate the room|Put up colourful decorations for the party.
sing a birthday song|Sing to celebrate someone's birthday.`);
unit('en-g5-u15','Which health problem?',"What's the matter?",'I have @.',`a headache|My head hurts.
a toothache|One of my teeth hurts.
a sore throat|My throat hurts when I swallow.
a stomach ache|My stomach hurts.
a cough|I keep coughing.
a runny nose|Liquid keeps coming out of my nose.
a fever|My body temperature is higher than normal.
an earache|My ear hurts.`);
unit('en-g5-u16','Which weather description?',"What's the weather like?",'It is @.',`sunny|The sun is shining brightly.
cloudy|Clouds cover most of the sky.
rainy|Water drops fall from clouds.
windy|The air is moving strongly.
snowy|Snowflakes are falling.
foggy|Tiny drops in the air make it hard to see far.
hot|The temperature is very high.
cold|The temperature is very low.`);
unit('en-g5-u17','Which story character?','Who is the main character in this short clue?','It is @.',`a hare|A fast animal with long ears, like a rabbit.
a tortoise|A slow land animal with a shell.
a fox|A wild animal with reddish fur and a bushy tail.
a crow|A black bird that makes a loud call.
a lion|A large cat; the male often has a mane.
a mouse|A small rodent with a long thin tail.
a farmer|A person who grows crops or raises animals.
a fisherman|A person who catches fish for a living.`);
export {units as extraEnglishUnits};
