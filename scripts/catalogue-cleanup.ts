/**
 * Explore Books catalogue curation.
 *
 * 1. HIDE — records that are programming-lab assignment text, web-link
 *    placeholders, or incomplete bibliographic fragments (author-only /
 *    publisher fragments) rather than genuine identifiable book records.
 *    They stay in the database with all their physical copy records, but are
 *    excluded from the public Explore Books catalogue (Book.catalogueHidden).
 *
 * 2. FIX — genuine textbooks whose title/author fields were mangled when they
 *    were extracted from syllabus reference lists (author stored as title,
 *    publisher/edition text bleeding into the author field, a trailing ": “"
 *    from the source line). The corrected fields always identify the one real
 *    book — nothing is invented.
 *
 * Run: bun scripts/catalogue-cleanup.ts
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

/* -------- records that are NOT genuine book records — hide them -------- */
const HIDE_IDS: string[] = [
  // programming-lab assignment / exercise text displayed as titles
  "cmxamc9kz016dkz6wjco0qxj8", // "Create a JAVA class called Student…"
  "cmxamc9lb0171kz6wpshvaxyx", // "Create two packages P1 and P2…"
  "cmxamc9ki015dkz6wjsh2fdym", // "Define a function which takes TWO objects…"
  "cmxamc9l8016vkz6wsq7h4klz", // "Demonstrate dynamic dispatch using abstract class…"
  "cmxamc9kt0161kz6wbhl2p57f", // "Demonstrate the following operations and sign extension…"
  "cmxamc9l6016pkz6ww6afadfo", // "Design a super class called Staff…"
  "cmxamc9kb0151kz6w3pe86xvf", // "Develop a program to backing Up a given Folder…"
  "cmxamc9jz014dkz6wleldc1f1", // "Read N numbers from the console…"
  "cmxamc9k3014jkz6ws9kr9o3c", // "Read a multi-digit number…"
  "cmxamc9k6014pkz6wncaskkca", // "Use dictionary…"
  "cmxamc9kk015jkz6w70qblr6c", // "Use list to store the marks…"
  "cmxamc9k9014vkz6wza6r9pbf", // "Use string methods strip()…"
  "cmxamc9mo018vkz6wenagxrbb", // "Write a C++ program function which handles array…"
  "cmxamc9mg018dkz6wb8j9ia09", // "Write a C++ program to create a text file…"
  "cmxamc9m5017vkz6wapjdya3q", // "Write a C++ program to demonstrate function overloading…"
  "cmxamc9m0017jkz6wvdvbzu5j", // "Write a C++ program to find the sum…"
  "cmxamc9lw017dkz6w9axf018z", // "Write a C++ program to sort the elements…"
  "cmxamc9m3017pkz6wzfi5a5z8", // "Write a C++ program to swap 2 values…"
  "cmxamc9l3016jkz6wk7g4f5l3", // "Write a JAVA program demonstrating Method overloading…"
  "cmxamc9kn015pkz6wk2j4spls", // "Write a JAVA program that prints all real solutions…"
  "cmxamc9le0177kz6w0p54xbqq", // "Write a JAVA program to read two integers…"
  "cmxamc9kq015vkz6wgsjct20t", // "Write aJAVAprogram for multiplication of two arrays."
  "cmxamc9ke0157kz6wzzkg31st", // "Write a function named DivExp…"
  "cmxamc9ml018pkz6w2z2p5qvn", // "Write a function which throws a division by zero…"
  "cmxamc9mj018jkz6wi1vsm24q", // "Write aC++ program to write and read time…"
  "cmxamc9kv0167kz6wjs6akagn", // "Write aJAVA program to sort list of elements…"
  "cmxamc9jx0147kz6wkeatfkpe", // "a. Develop a program to generate Fibonacci sequence…"
  "cmxamc9ju0141kz6wq1rhyr4n", // "a. Develop a program to read the student details…"
  "cmxamc9mc0187kz6wkp2wix1g", // "vehicle" / "I am a vehicle" (OOP exercise)
  "cmxamc9m90181kz6wgzf4hdmx", // "This is a shape" / "Polygon is a shape" (OOP exercise)
  // web-link placeholder, not a book
  "cmxamc9cf00v7kz6wknv45i2j", // "SWAYAM / NPTL/ MOOCS/ We blinks…"
  // incomplete bibliographic fragments — no identifiable book record
  "cmxamc9fb00yjkz6wsie3ihl8", // "Bansal R. K." (author-only entry)
  "cmxamc9ja012vkz6waz5attx1", // "Bilitewski B." / "Hard He G."
  "cmxamc9f700ydkz6who9nymty", // Kernighan/Ritchie author-only duplicate of the ISBN record
  "cmxamc9cp00vpkz6wg9xr89oq", // "Advanced Engineering Mathematics" / "E. Kreyszig: “" duplicate
  "cmxamc9cm00vjkz6w4jzk2i6y", // "Higher Engineering Mathematics" / "B. S. Grewal: “" duplicate
  "cmxamc9h900zvkz6w5r4vckwl", // "Higher Engineering Mathematics" / "H.K. Dass…" duplicate
  "cmxamc9ii012dkz6wdxqzjuz8", // "HarharaIyer G" / "Green Building Fundamentals" (not identifiable)
  "cmxamc9jf0137kz6wic0yyrjb", // "Nicholas" / "P."
  "cmxamc9jr013vkz6w5d5skdue", // "Pierre R. C" / "and Loïc J.B"
  "cmxamc9ik012jkz6wzr6dwbxn", // "Principles & Practices 3 16-2-2023" (date bleed fragment)
  "cmxamc9j7012pkz6w0yd2wicu", // "Tchobaanoglous" / "G."
  "cmxamc9gq00zdkz6wyx7ci0o7", // "Timoshenko S" / "Young D. H." (no title)
  // course-reference entries with no identifiable bibliographic record
  "cmxamc9be00tjkz6wwgn4d23b", // "Constitution of India" / "Not listed in syllabus line"
  "cmxamc9bm00tvkz6we8rl8mh4", // "Constitution of India, Professional Ethics…" / "Not listed…"
  "cmxamc9br00u1kz6w0qe0y5v6", // "The Constitution of India" / "Not listed in syllabus line"
  "cmxamc9bu00u7kz6wc47qideh", // "Samvidhana Odu" / "Not listed in syllabus line"
  "cmxamc9c200ujkz6wq4yewobp", // "Scientific Foundations of Health" / "Not listed…"
  "cmxamc9cj00vdkz6wlhl85ndp", // "Scientific Foundations of Health (Health & Welness)…"
];

/* -------- genuine textbooks with mangled title/author fields — fix them --------
   Every correction restores the one real book the syllabus reference names. */
const FIXES: { id: string; title?: string; author: string }[] = [
  { id: "cmxamc9b600t7kz6w9p0w1p4k", title: "A Course in Technical English", author: "D. Praveen Sam, K. N. Shoba" },
  { id: "cmxamc9dm00wdkz6w82hx7mo3", author: "N. P. Bali and Manish Goyal" },
  { id: "cmxamc9hg0107kz6wot7ue9h9", title: "A Textbook of Electrical Technology", author: "B. L. Theraja, A. K. Theraja" },
  { id: "cmxamc9dp00wjkz6w7wtd90gi", author: "C. Ray Wylie, Louis C. Barrett" },
  { id: "cmxamc9hd0101kz6wg5ig8g02", title: "Basic Electrical Engineering", author: "D. C. Kulshreshtha" },
  { id: "cmxamc9fl00yvkz6wfkpfoarv", title: "Mechanics for Engineers", author: "F. P. Beer, E. R. Johnston" },
  { id: "cmxamc9gw00zjkz6wnmkw08ty", title: "Engineering Mechanics", author: "S. S. Bhavikatti" },
  { id: "cmxamc9e000x1kz6way8dhapd", author: "James Stewart" },
  { id: "cmxamc9em00xpkz6wftnibnz3", author: "William Stallings" },
  { id: "cmxamc9er00xvkz6wk4e5fn9n", author: "Kenneth H. Rosen" },
  { id: "cmxamc9f300y7kz6w8p1n06pg", title: "Programming in ANSI C", author: "E. Balaguruswamy" },
  { id: "cmxamc9hp010pkz6wqcsrxw1x", title: "Electrical Technology", author: "Edward Hughes" },
  { id: "cmxamc9ht010vkz6wpridjy64", title: "A Course in Electrical and Electronic Measurements and Instrumentation", author: "A. K. Sawhney" },
  { id: "cmxamc9cs00vvkz6w4wewoe1g", author: "David M. Burton" },
  { id: "cmxamc9by00udkz6w8pwzsx0e", author: "M. Govindarajan, S. Natarajan, V. S. Senthilkumar" },
  { id: "cmxamc9ds00wpkz6w8edosul7", title: "Engineering Mathematics for Semester I and II", author: "C. B. Gupta, S. R. Singh, Mukesh Kumar" },
  { id: "cmxamc9d000w7kz6ww350b76l", author: "Srimanta Pal, Subodh C. Bhunia" },
  { id: "cmxamc9b300t1kz6w73w6e3kq", author: "Cengage Learning India" },
  { id: "cmxamc9b000svkz6wvy0cwewr", title: "English for Engineers", author: "N. P. Sudharshana, C. Savitha" },
  { id: "cmxamc9cc00v1kz6wo49ghvkq", title: "Health Psychology", author: "Shelley E. Taylor" },
  { id: "cmxamc9c900uvkz6w32sl2u01", title: "Health Psychology", author: "Charles Abraham, Mark Conner" },
  { id: "cmxamc9c600upkz6w7ralrvgq", title: "Health Psychology: A Textbook", author: "Jane Ogden" },
  { id: "cmxamc9cv00w1kz6wofke7prp", author: "V. Ramana" },
  { id: "cmxamc9dw00wvkz6wz06cx67b", author: "H. K. Dass, Rajnish Verma" },
  { id: "cmxamc9ig0127kz6wcxq01epl", author: "Raj Kamal" },
  { id: "cmxamc9id0121kz6wks5js49z", author: "S. R. N. Reddy, Rachit Thukral, Manasi Mishra" },
  { id: "cmxamc9bi00tpkz6wzmvzid7d", title: "Introduction to the Constitution of India", author: "Durga Das Basu" },
  { id: "cmxamc9fq00z1kz6w8o1brsqe", title: "Engineering Mechanics", author: "Irving H. Shames" },
  { id: "cmxamc9ji013dkz6wh5der92f", title: "Introduction to Biosensors", author: "Jeong-Yeol Yoon" },
  { id: "cmxamc9fg00ypkz6wktrfpfk9", title: "Elements of Civil Engineering and Engineering Mechanics", author: "B. K. Kolhapure" },
  { id: "cmxamc9e800x7kz6wazlixymz", author: "David C. Lay" },
  { id: "cmxamc9ei00xjkz6wodjqx5fb", author: "Gilbert Strang" },
  { id: "cmxamc9ec00xdkz6wz93gwx9r", author: "Gareth Williams" },
  { id: "cmxamc9i4011jkz6w7jm1gkhd", title: "Manufacturing Technology: Foundry, Forming and Welding", author: "P. N. Rao" },
  { id: "cmxamc9ba00tdkz6w3lwqzscn", title: "Practical English Usage", author: "Michael Swan" },
  { id: "cmxamc9hm010jkz6wqi3h84f4", title: "Principles of Electrical Engineering and Electronics", author: "V. K. Mehta, Rohit Mehta" },
  { id: "cmxamc9gm00z7kz6wzd3t5ajb", title: "Engineering Mechanics: Principles of Statics and Dynamics", author: "R. C. Hibbler" },
  { id: "cmxamc9h200zpkz6w7qm8eenn", title: "Engineering Mechanics", author: "K. Vijaya Kumar Reddy, K. Suresh Kumar" },
  { id: "cmxamc9ew00y1kz6wlncys81z", title: "Computer Fundamentals and Programming in C", author: "Reema Thareja" },
  { id: "cmxamc9ia011vkz6w9n3wha7h", author: "Appu Kuttan K. K." },
  { id: "cmxamc9jn013pkz6ws306y0mv", title: "Novel Approaches in Biosensors and Rapid Diagnostic Assays", author: "Zvi Liron" },
  { id: "cmxamc9jl013jkz6wbnmeh97h", title: "Recognition Receptors in Biosensors", author: "Mohammed Zourob" },
  { id: "cmxamc9ax00spkz6wsmccrlmx", title: "Technical Communication", author: "Gajendra Singh Chauhan et al." },
  { id: "cmxamc9jd0131kz6wjsco0f5g", title: "Integrated Solid Waste Management: A Life Cycle Inventory", author: "F. R. McDougall, P. R. White, P. R. Franke, P. Hindle" },
  { id: "cmxamc9a400sjkz6wj5up3xft", title: "Electrical Engineering Drawing", author: "S. K. Bhattacharya" },
];

async function computeSearchText(bookId: string): Promise<string> {
  const b = await db.book.findUnique({
    where: { id: bookId },
    include: { subject: true, category: true, department: true },
  });
  if (!b) return "";
  return [b.title, b.author, b.isbn, b.publisher, b.subject?.name, b.subject?.code, b.category?.name, b.department?.code]
    .filter(Boolean).join(" ").toLowerCase();
}

async function main() {
  const hidden = await db.book.updateMany({
    where: { id: { in: HIDE_IDS } },
    data: { catalogueHidden: true },
  });
  console.log(`hidden: ${hidden.count} records (of ${HIDE_IDS.length} intended)`);

  let fixed = 0;
  for (const f of FIXES) {
    const data: Record<string, string> = { author: f.author };
    if (f.title) data.title = f.title;
    await db.book.update({ where: { id: f.id }, data });
    await db.book.update({ where: { id: f.id }, data: { searchText: await computeSearchText(f.id) } });
    fixed++;
  }
  console.log(`fixed: ${fixed} records (of ${FIXES.length} intended)`);

  const total = await db.book.count();
  const visible = await db.book.count({ where: { catalogueHidden: false } });
  console.log(`catalogue: ${visible} visible / ${total} total records`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
