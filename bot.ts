import { App, BlockAction, ButtonAction, webApi, } from "@slack/bolt";
import { KnownBlock, } from "@slack/types"
import process from "node:process";
import sharp from "npm:sharp";
import "@std/dotenv/load"; // need otherwise "Missing environment variables. Check for your bot & app tokens." this is deprecated though
import { parse } from "jsr:@libs/xml";
import { delay } from "jsr:@std/async/delay"
const botToken = process.env.BOT_TOKEN;
const appToken = process.env.APP_TOKEN;
const password: string = process.env.PASSWORD ?? "";
const nation=`democratic_republic_of_hack_club`;
const userAgent = `${nation}, ${process.env.USER_AGENT}`;

const chamberChannel = process.env.NOTIFICATION_CHANNEL;
const legislationUsergroup = process.env.USERGROUP; // people who can vote
const slackCanvas = process.env.SLACK_CANVAS_ID;
const webhookUrl = process.env.WEBHOOK;
// import { Database } from "jsr:@db/sqlite";

let isLoggedIn = false;
let storedIssues = {};
let loginPin: string  = '4'; // placeholder number. dodgy null type guard
let autologin: string | null = 'default';
let votingPeriodMin : number = 30;

if ( !botToken || !chamberChannel || !legislationUsergroup || !webhookUrl ) { // Missing env safeguard
  throw new Error("Missing environment variables. Check for your bot & app tokens, or the channels you configured.");
}

export const app = new App({
  token: botToken,
  appToken: appToken,
  socketMode: true,
  extendedErrorHandler: true,
});

const botUserID = (await app.client.auth.test()).user_id ?? process.env.BOT_USER_ID; // for files, env config shoudlnt be necessary at all
console.log(botUserID);

// response shape of one of many from one like https://www.nationstates.net/cgi-bin/api.cgi?nation=testlandia
interface nationStates{
    NATION: {
        NAME: string;
        TYPE?: string;
        MOTTO?: string;
        CATEGORY?: string;
        UNSTATUS?: string;
        ENDORSEMENTS?: string;
        ISSUES_ANSWERED?: string;
        REGION?: string;
        POPULATION?: string;
        TAX?: string;
        ANIMAL?: string;
        CURRENCY?: string;

        FLAG?: string;
    }
// ? fixed, marks as optional 
}

async function getNation(requestedNation: string): Promise<nationStates> { // dodgy comment
    try {
        const response = await fetch(`https://www.nationstates.net/cgi-bin/api.cgi?nation=${requestedNation}`);
        const body = response.text()
        // console.log(await body);
        const parsed: nationStates = parse(await body) as unknown as nationStates;
        return parsed;
    } catch (error) { 
        console.log("error fetching nation:", error);
        // return {NATION: {NAME: requestedNation}};
        throw new Error(`ERROR NATION NAME IS NULL OR ERROR: ${error}`);
    }
}

app.command("/nationstates", async ({ command, ack, respond }) => {
    try{await ack();
    const rawArgs = command.text.match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g) || [];
    // Strip the surrounding quotes
    const args = rawArgs.map(arg => arg.replace(/^["']|["']$/g, '')); // regex from googlai to add options since slack doesnt do this natively it seems 🥀
    const requestedNation = args[0] || nation;
    console.log(`Req Nat: ${requestedNation}`);

    let payload: nationStates;
    try{
    /*const*/ payload/*:nationStates*/ = await getNation(requestedNation); // ?? {NATION: {NAME: requestedNation}};
    } catch(error){
        respond({text: `Error looking up nation ${requestedNation}, are you sure it exists?`});
        throw new Error(`Error looking up nation ${requestedNation}: ${error}`);
    }
    console.log(`payload:`, payload);
    // if ( payload === undefined) {throw new Error(`ERROR NATION PAYLOAD IS NULL OR UNDEFINED`)};
    const flagUrl = payload.NATION.FLAG!;
    console.log(`Flag URL:`, flagUrl);
        // {type: "image", title: {type: "plain_text", text: String(payload.NATION.NAME)}, alt_text: String(payload.NATION.FLAG), slack_file: {id: flagImage,},},
        // {type: "image", title: { type: "plain_text", text: `Flag of ${String(payload.NATION.NAME)}`}, image_url: String(payload.NATION.FLAG), alt_text: `Flag of ${String(payload.NATION.NAME)}` },
        // {type: "image", title: {type: "plain_text", text: String(payload.NATION.NAME)}, alt_text: String(payload.NATION.FLAG), slack_file: {id: flagImage,},},

    const imageBlock : KnownBlock = flagUrl.endsWith(".svg") ? { type: "image", title: {type: "plain_text", text: String(payload.NATION.NAME)}, alt_text: `Flag of ${String(payload.NATION.NAME!)}`, slack_file: {id: await convertUploadSvg(payload.NATION.FLAG!, payload.NATION.NAME),}, }
        :{ type: "image", title: {type: "plain_text", text: String(payload.NATION.FLAG)}, alt_text: `Flag of ${String(payload.NATION.NAME)}`, image_url: payload.NATION.FLAG!    };
    // const flagImage = await convertUploadSvg(payload.NATION.FLAG!, `Flag of ${payload.NATION.FLAG}`);
    // if (payload.NATION.FLAG?.endsWith(".svg")) { await convertUploadSvg(payload.NATION.FLAG!, `Flag of ${payload.NATION.FLAG}`); } else {  flagImage = payload?.NATION?.FLAG ?? "" }
    // if (flagImage === "notSVG") { console.log('uhhx'); };

    // const name = payload.NATION.NAME;
    try{
    const responseAttempt = await respond(
        {   text: String(payload.NATION.NAME),
            unfurl_media: true,
            blocks: [
            { type: 'markdown',
            text: `# __${String(payload.NATION.NAME)}__\n
*Type*: ${JSON.stringify(payload.NATION.TYPE)} 
*Category*: ${JSON.stringify(payload.NATION.CATEGORY)}
*Motto*: ${JSON.stringify(payload.NATION.MOTTO)}
*UN Status*: ${JSON.stringify(payload.NATION.UNSTATUS)}
*Issues Answered*: ${JSON.stringify(payload.NATION.ISSUES_ANSWERED)}
*Region*: ${JSON.stringify(payload.NATION.REGION)}
*Population*: ${JSON.stringify(payload.NATION.POPULATION)}
*Tax*: ${JSON.stringify(payload.NATION.TAX)}
*Currency*: ${JSON.stringify(payload.NATION.CURRENCY)}
*Flag*: ${String(payload.NATION.FLAG)}
`},
        imageBlock,
    ],},
    );console.log(`Respond response:`, responseAttempt);} catch (error) {await console.error(`Error:`, error); await respond({text: `error: ${error}`} )}
    }catch (error) {console.error(error);}
});

app.command("/national-notifs", async ({ command, ack, respond }) => {
    try{await ack();
        // if (await isUserInGroup(command.user_id) == false) 
        if (await !isUserInGroup(command.user_id)) // this syntax does not work. I am not yet a legislator so I am aborting this 
            {  respond(`You must be one of the <!subteam^${legislationUsergroup}> to do this action.`); return;    };
        const notifs = await fetchNotifications();
        respond({text: notifs})
    } catch(error) {console.error(error)}
});

app.command("/national-issues", async ({command, ack, respond,logger}) => {
    try {await ack(); // was causing issues without ofc
        if (command.channel_id != chamberChannel) { await respond({text: `You can only use this command in <#${chamberChannel}>!`}); logger.error(`Command used by ${command.user_id} outside of channel`); return;}

        const rawIssues :any = await fetchIssues();
        // respond({text: issues});
        const issues = await parseIssues(rawIssues); // ah ofc I have to parse it first
        let issueMessages = [];

        for (const issueItem of issues) {
            // if (issue.nation.id = isInDatabase) {} =
            console.log(`Issue #${issueItem.id}: ${issueItem.title} `); 
            // <insert blocks for each issue here>
            
            console.log(issueItem.id);
            // let elements = [];
            /*for (const opt of issueItem.options) {
                console.log(`Option #${opt.id}: ${opt.text} `);
                elements.push({
                    type: 'button',
                    text: { type: 'plain_text', text: opt.text },
                    action_id: 'issue-vote',
                    value: opt.id,
                })
            }*/

            // const blocks = [
            let blocks: KnownBlock[] = [
                {
                    type: "markdown", // note to self plain_text doesnt exist
                    // text: issueItem.text,
                    text: `# Issue #${issueItem.id} - ${issueItem.title}\n${issueItem.text}`,
                },
                // {                    type: 'actions',                    block_id: issueItem.id,                    elements: elements,                },
                {
                    type: "image",
                    title: {type: "plain_text", text: `Banner 1: ${issueItem.pic1}`,},
                    block_id: "pic1",
                    image_url: `https://nationstates.net/images/banners/${issueItem.pic1}.jpg`, // example: b38? https://www.nationstates.net/images/banners/b38.jpg 
                    alt_text: `${issueItem.pic1}.jpg`,
                },
                {
                    type: "image",
                    title: {type: "plain_text", text: `Banner 2: ${issueItem.pic2}`,},
                    block_id: "pic2",
                    image_url: `https://nationstates.net/images/banners/${issueItem.pic2}.jpg`, // example: b38? https://www.nationstates.net/images/banners/b38.jpg 
                    alt_text: `${issueItem.pic2}.jpg`,
                },
                /*{                    type: "section",                    text: {                        "type": "mrkdwn",                        "text": issueItem.options[0].text,                    },
                    accessory: {
                        "type": "button",
                        "text": {"type":"primary", "text": "option #0"},
                        "style": "primary",
                        "value": "approve",
                        "action_id": "issue-vote"                    },                },*/
            ];

                for (const opt of issueItem.options) {
                    console.log(`Option #${opt.id}: ${opt.text} `);
                    blocks.push({
                        type: "section",
                        text: {
                            type: "plain_text",
                            text: opt.text,
                        },
                        accessory: {
                            type: "button",
                            text: {type:"plain_text", text: String(opt.id)},
                            style: "primary",
                            action_id: "issue-vote",
                            value: String(opt.id), // because of issue `Error: Type 'String' is not assignable to type 'string'.  'string' is a primitive, but 'String' is a wrapper object. Prefer using 'string' when possible.
                        },
                    },)
            }
            
            const issueMessage = await app.client.chat.postMessage({
                channel: command.channel_id,
                text: issueItem.text,
                blocks: blocks, // the option text is too long for each button sadly (76)
            })
            // 🔽 this is a pain/will be a pain. one liner doesnt work unfortunately, so I do ANOTHER loop of issueitems. also if I get more than 10 imma be cooked
            for (const option of issueItem.options) {await reactToMessage(command.channel_id, numberWords[Number(option.id)], issueMessage.ts!);};
            // await issueItem.options.forEach(option => {reactToMessage(command.channel_id, numberWords[Number(option.id)], issueMessage.ts!);});

            await sleep(votingPeriodMin);
            // await sleep(3);
            // const reactions = await readReactions(command.channel_id, issueMessage.ts!);
            const ranked = await tallyVotes(command.channel_id, issueMessage.ts!); // readReactions is alr called here
            // await app.client.chat.update({ channel: command.channel_id, ts: issueMessage.ts!, text: ``});

            const answerResponse = await answerIssue(issueItem.id, numberWords.indexOf(ranked.name));
            console.log(`Chosen option: ${numberWords.indexOf(ranked.name)}`)

            // let statChangesBlocks = answerResponse?.rankings?.map((rank: string) =>({type: "card", text: `${rank.rankName}`})); // to make cards, 
            let answerBlocks: KnownBlock[] = [
                {
                    type: "markdown",
                    text: `# Issue #${issueItem.id} ${issueItem.title} - Chosen Option ${numberWords.indexOf(ranked.name)}
> *${String(answerResponse?.headlines?.join("\n> "))}*


${String(answerResponse?.desc)}                    
${String(answerResponse?.rankings?.join("\n"))}
`
                }
            ];
            // await sendMessage(command.channel_id, `${answerResponse?.desc}`, [], answerBlocks);
            // await app.client.chat.postMessage({ channel:command.channel_id, text:`${JSON.stringify(answerResponse?.desc)}`, blocks: answerBlocks, thread_ts: issueMessage.ts!, reply_broadcast: true, });
            await app.client.chat.postMessage({ channel:command.channel_id, text:`${String(answerResponse?.desc)}`, blocks: answerBlocks, thread_ts: issueMessage.ts!, reply_broadcast: true, });
            
        }
        // yea how I gonna do multiple at once and wait each one. if I want one by one this will help but might make voting impossible

        // await new Promise((resolve) => setTimeout(resolve, votingPeriodMin * 1000 * 60 ))
        // use @std/async/delay? to add abort with button?
        
        // respond({text: await JSON.stringify(await parseIssues(rawIssues))})
        
        // readReactions(issueMessages);
        
        // const answerResponse = await answerIssue(issues[0].id, Number(issues[0].options[9]));
        // await sendMessage(command.channel_id, `${answerResponse?.desc}`);

    } catch (error) {   console.error(error);   }
})

// async function asyncIssueAnswerHandle() {;}; // so multiple issues can be voted at once without blocking?
async function issueAnswerCycle() {
    const rawIssues :any = await fetchIssues();
    // respond({text: issues});
    const issues = await parseIssues(rawIssues); // ah ofc I have to parse it first
    let issueMessages = [];

    // for (const issueItem of issues) {
    const issueItem = issues[0];
        // if (issue.nation.id = isInDatabase) {} =
        console.log(`Issue #${issueItem.id}: ${issueItem.title} `); 
        // <insert blocks for each issue here>
        
        console.log(issueItem.id);
    
        let blocks: KnownBlock[] = [
            {
                type: "markdown",
                text: `# Issue #${issueItem.id} - ${issueItem.title}\n${issueItem.text}`,
            },
            {
                type: "image",
                title: {type: "plain_text", text: `Banner 1: ${issueItem.pic1}`,},
                block_id: "pic1",
                image_url: `https://nationstates.net/images/banners/${issueItem.pic1}.jpg`, // example: b38? https://www.nationstates.net/images/banners/b38.jpg 
                alt_text: `${issueItem.pic1}.jpg`,
            },
            {
                type: "image",
                title: {type: "plain_text", text: `Banner 2: ${issueItem.pic2}`,},
                block_id: "pic2",
                image_url: `https://nationstates.net/images/banners/${issueItem.pic2}.jpg`, // example: b38? https://www.nationstates.net/images/banners/b38.jpg 
                alt_text: `${issueItem.pic2}.jpg`,
            },
        ];
    
}; // to put a lot of the code in the above app.command() to stop clutter

const sleep = (mins: number) => new Promise((resolve) => setTimeout(resolve, mins * 1000 * 60)); // async delay, input in minutes
const numberWords = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "twelve", "thirteen", "fourteen", "fifteen",];

interface nationIssue {
    // issueId: string;
        id: string; // id has to be string. goes for everything below as well
        title: string;
        text: string;
        author?: string;
        editor?: string;
        pictures?: string[];
        pic1?: string;
        pic2?: string;
        newspaper?: string
        // OPTION_0: string;
        options: Array<{id: String, text: string}>
}

const XMLtoArray = <T>(val: T | T[] | null | undefined ): T[] => !val ? [] :Array.isArray(val)? val: [val]; // something to parse xml as array idk from google type normaliser
export async function parseIssues(XML: string): Promise<nationIssue[]> {
    const raw : any = parse(XML) as unknown;
    const rawIssues = await XMLtoArray(raw?.NATION?.ISSUES?.ISSUE)
    const parsedIssues = rawIssues.map((issue: any) =>({
        // id: String(issue.NAME),
        id: String(issue["@id"]), // @ is the one confirmed to work
        // id: String(issue["#id"]),
        title: String(issue.TITLE),
        text: String(issue.TEXT),
        author: String(issue.AUTHOR),
        editor: String(issue.EDITOR),
        // pictures: [issue.PIC1, issue.PIC2].filter(Boolean),
        pic1: issue.PIC1,
        pic2: issue.PIC2,
        newspaper: String(issue.NEWSPAPER),
        options: XMLtoArray(issue.OPTION).map((opt: any) => ({ // yea idk
            // id: String(opt.ID ?? ""),
            id: String(opt["@id"] ?? [""]),
            // id: String(opt["#id"] ?? [""]),
            // text: String(opt.TEXT ?? "")
            text: String(opt["#text"] ?? [""])
        }))
    }));
    return parsedIssues;
}

export interface issueRes {
    ok: boolean;
    error?: string;
    desc: string;
    rankings?: string[];
    unlocks?: string[];
    reclassifications?: string[];
    new_policies?: string[]; 
    removed_policies?: string[];
    headlines?: string[];
}

async function answerIssue(issueId: string, chosenOptionId: number) {
    // const body = new URLSearchParams({nation: nation, c: "issue", issue: issueId, option: String(chosenOptionId)});
    const request = await fetch(
        `https://www.nationstates.net/cgi-bin/api.cgi?nation=${nation}&c=issue&issue=${issueId}&option=${chosenOptionId}`,    {
            // method: "POST", // needs own urlsearchparams or sum
            method: "GET",
            headers: {
                "Authorisation": userAgent,
                "X-Password": password
            },
            // body,
    });
    console.log(request);
    const xmlText = await request.text();
    if (!request.ok) { throw new Error(`ERROR: ${request.status} ${request.statusText}`);}
    // return parse(xmlText);
    const raw : any = parse(xmlText) as unknown;
    // const rawResponse = await XMLtoArray(raw?.NATION?.ISSUE);
    // const rawIssues = await XMLtoArray(raw?.NATION?.ISSUES?.ISSUE)
    const rawResponse = raw.NATION.ISSUE ?? raw.NATION;

    if (!rawResponse|| rawResponse.ERROR) {
        console.log("an error occured, response is null")
        return
    }

    console.log(rawResponse);
    const answerBody: issueRes = { ok: rawResponse.OK, desc: String(rawResponse.DESC), rankings: XMLtoArray(rawResponse.RANKINGS?.RANK).map((rank: any) =>{
        const isPositive = Number(rank.CHANGE) >= 0 ? "+": "";
        const rankName = census_cache[rank["@id"]].censusname;
        const rankScale = census_cache[rank["@id"]].censusscale;
        const rankDesc = census_cache[rank["@id"]].censusdesc.ndesc;
        /*const rankInfoObject = {rankName: rankName, rankScale: rankScale, rankDesc: rankDesc, changes: `Score: ${rank.SCORE}, change: ${rank.CHANGE}, pchange: ${rank.PCHANGE}`};
        return rankInfoObject*/
        // return `Stat #${rank["@id"]}: ${rank.SCORE} ${rank.CHANGE} / ${rank.PCHANGE}`
        return `*Stat ${rankName}*: ${rankDesc} \n Measured with ${rankScale} \n *Score*: ${rank.SCORE} ${isPositive}${rank.CHANGE} / ${rank.PCHANGE} (Change/PChange)`
        }),
        unlocks: XMLtoArray(rawResponse.UNLOCKS?.BANNER).map((b:any) => `Unlocked ${b}`), // a 'community verified schema not fully documented in the api docs`
        new_policies: XMLtoArray(rawResponse.NEW_POLICIES?.POLICY).map((p: any) => `New Policy - ${p.NAME}: ${p.DESC}`),
        removed_policies: XMLtoArray(rawResponse.REMOVED_POLICIES?.POLICY).map((p: any) => `Removed Policy - ${p.NAME}`),
        headlines: XMLtoArray(rawResponse.HEADLINES?.HEADLINE).map((h: any) => `"${h}"`),
    };
    console.log(answerBody);
    return answerBody
}

async function fetchIssues() {
    // await login();

    const response = await fetch(`https://www.nationstates.net/cgi-bin/api.cgi?nation=${nation}&q=issues`, {
        method: "GET",
        headers: {
            // "Authorisation": nation,
            "Authorisation": userAgent, // actually not
            // "User-Agent": userAgent,
            "X-Password": password,
        }
    });
    const issueBody = await response.text();
    // console.log(response);
    console.log(issueBody);
    return issueBody;
}

async function postIssues(channel:string, issues: nationIssue[], issue?: nationIssue) {
    // const rawIssues : any = await fetchIssues();
    // const parsedIssues = await parseIssues(rawIssues);

    if (!issue) throw new Error(`No issue exists in postissues`);

    // for (const issueItem of issues) {        issueItem.text    }
    const issueItem = issue ?? issues[0];
    let blocks : any = [
        {
            type: "markdown",
            text: `# Issue #${issueItem.id} - ${issueItem.title}\n${issueItem.text}`,
        },
        {
            type: "image",
            title: {type: "plain_text", text: `Banner 1: ${issueItem.pic1}`,},
            block_id: "pic1",
            image_url: `https://nationstates.net/images/banners/${issueItem.pic1}.jpg`, // example: b38? https://www.nationstates.net/images/banners/b38.jpg 
            alt_text: `${issueItem.pic1}.jpg`,
        },
        {
            type: "image",
            title: {type: "plain_text", text: `Banner 2: ${issueItem.pic2}`,},
            block_id: "pic2",
            image_url: `https://nationstates.net/images/banners/${issueItem.pic2}.jpg`, // example: b38? https://www.nationstates.net/images/banners/b38.jpg 
            alt_text: `${issueItem.pic2}.jpg`,
        },
    ];
    for (const opt of issueItem.options) {
        console.log(`Option #${opt.id}: ${opt.text} `);
        blocks.push({
            type: "section",
            text: {
                type: "plain_text",
                text: opt.text,
            },
            accessory: {
                type: "button",
                text: {type:"plain_text", text: String(opt.id)},
                style: "primary",
                action_id: "issue-vote",
                value: String(opt.id), // because of issue `Error: Type 'String' is not assignable to type 'string'.  'string' is a primitive, but 'String' is a wrapper object. Prefer using 'string' when possible.
            },
        },)
    }

    const payload = {
        text: issue.text,
        blocks: blocks,
    };

    await fetch(webhookUrl!, {
        method: "POST", headers: {'Content-type': 'application/json'}, 
        body: JSON.stringify(payload),
    });
    /*app.client.chat.postMessage({
        channel: channel,
        text: issue.text,
        blocks: [
            
        ]
    })*/
    
}

app.action<BlockAction<ButtonAction>>(`answer-issue`, async ({ ack, action, say, body, client, logger}) => {
  await ack();
  try {
    // answerIssue();
    const groupUsers = await client.usergroups.users.list({
        usergroup: legislationUsergroup! 
    })

    if (!groupUsers.users?.includes(body.user.id)) {
        say("You are not a legislator permitted to complete this action.");
        return;
    }

    const issueId = await action.block_id; // block id to collect the issueid
    const optionId = await action.value;

    logger.info(`Answered issue `)
    
    console.log(`Answered issue after close`);  
    } catch (error) {
      console.log(error);
      logger.error(error);
    }  
})

async function fetchNotices(){ const noticeResponse = await fetch(`https://www.nationstates.net/cgi-bin/api.cgi?nation=${nation}&q=notices`,
    {method:"GET",headers:{"User-Agent": userAgent, "X-Password": password}}); const body=await noticeResponse.text(); return body;}
async function fetchNotifications() { //unread rn
    const notificationResponse = await fetch(`https://www.nationstates.net/cgi-bin/api.cgi?nation=${nation}&q=unread`, { 
        method: "GET",
        headers: {
            // "Authorisation": nation,
            "User-Agent": userAgent,
            "X-Password": password
        }
    });
    const body = await notificationResponse.text();
    // console.log(notificationResponse);
    console.log(body);
    console.log(notificationResponse.headers.get("X-Autologin"));
    autologin = notificationResponse.headers.get("X-Autologin");
    return body;
}
// curl -H "X-Password: hunter2" -A "UserAgent Example" "https://www.nationstates.net/cgi-bin/api.cgi?nation=testlandia&q=unread"

async function login() {
    if (isLoggedIn == false) {
        // const response = await fetchNotifications();
        // const response = await fetchNotifications();
        try {
        const loginResponse = await fetch(`https://www.nationstates.net/cgi-bin/api.cgi?nation=${nation}&q=ping`, { // ping request
            method: "GET",
            headers: {
            "User-Agent": userAgent,
            // "Authorisation": userAgent,
            // "X-Password": password
            "X-Pin": loginPin
        }});
        
        if (!loginResponse.ok) {
            console.log(`PIN failed with Error: ${loginResponse.status}, trying password`);
            await fetch(`https://www.nationstates.net/cgi-bin/api.cgi?nation=${nation}&q=ping`, {
                method: "GET",
                headers: {
                    "User-Agent": userAgent,
                    "X-Password": password
                }
            })
            loginPin = loginResponse.headers.get("X-Pin") ?? '4';
            isLoggedIn = true;
            // throw new Error(`HTTP Error: ${loginResponse.status}`);
        }

        // autologin = loginResponse.headers.get("X-Autologin");
        // if (loginPin == loginResponse.headers.get("X-Pin")) {
            // return
        // } else {
            // loginPin = loginResponse.headers.get("X-Pin") ?? '4';
        // }
        // loginPin = loginResponse.headers.get("X-Pin") || '4';
        } catch (error) {   console.log(error);  }
    } else {
        return
    }
    // response
}

// indev, unstable, subject to unwarned change
async function writeDispatch() {
    const body = new URLSearchParams({
        c:"dispatch", dispatch: "edit", title: "test", text: "text", category: `1`, subcategory: `1`, dispatchid: `123`, 
    })
    
    const response = await fetch(`https://nationstates.net/cgi-bin/api.cgi?nation=${nation}&`, {
        method: "POST",
        headers: {
            "User-Agent": userAgent,
            
        },
        body,
    })
    console.log(response);
}
// Runs every 5 hours 
Deno.cron("Fetch Daily Issues", "0 */5 * * *", async () => {
    try {
        const rawIssues : any = await fetchIssues();
        const parsedIssues = await parseIssues(rawIssues);
            
        await postIssues(chamberChannel!, parsedIssues);
    } catch (error) {
        exceptionException(error);   
    }    
});

const CENSUS_CACHE_PATH = "./census_dictionary.json";
// const CENSUS_CACHE = JSON.parse(await Deno.readTextFile("./census_dictionary.json"));
let census_cache: Record<string, any> = {};

try {
    census_cache = JSON.parse(await Deno.readTextFile(CENSUS_CACHE_PATH));
    console.log("Census file available, read.");
} catch {
    try{
        // census_cache = JSON.parse(await Deno.readTextFile(CENSUS_CACHE_PATH));
    // let censusToWrite = [];
    for (let i = 0; i<90; i++) {
        const res = await fetch(`https://www.nationstates.net/cgi-bin/api.cgi?q=censusname+censusscale+censusdesc&scale=${i}`,
            {method: "GET", headers: { Authorisation: userAgent }, });
            
        // console.log(res);
        const parsed : any = await parse(await res.text());
        // const world = parsed
        
        let entry = {
            "censusname": parsed.WORLD.CENSUS["#text"],
            "censusscale": parsed.WORLD.CENSUSSCALE["#text"],
            "censusdesc": {"ndesc": parsed.WORLD.CENSUSDESC.NDESC, "rdesc": parsed.WORLD.CENSUSDESC.RDESC }
        }
        console.log(entry);
        // censusToWrite.push(entry);
        census_cache[String(i)] = entry;
        await sleep(0.01); // 30/50 = 0.01 ratelimit
    }
    // const encodedNew = new TextEncoder().encode(String(censusToWrite));
    // Deno.writeFile( "./census_dictionary.json", encodedNew );
    await Deno.writeTextFile( CENSUS_CACHE_PATH, JSON.stringify(census_cache, null, 2) );
    }
catch (error) {
    throw new Error("something went wrong with writing to the cache file", error!);
}}

async function fetchRanks(id?: string) {
    let reqId :string;
    // if (!id) { }

    // https://www.nationstates.net/cgi-bin/api.cgi?nation=democratic_republic_of_hack_club&q=census;scale=all;mode=score+rank+rrank+prank+prrank
    // `https://www.nationstates.net/cgi-bin/api.cgi?q=censusname+censusdesc+censusscale;scale=${id}`;
    const res = await fetch(`https://www.nationstates.net/cgi-bin/api.cgi?q=censusname&scale=${id}`,{
        method: "GET",  headers: { Authorisation: userAgent }
    }); const xmlText = await res.text(); const parsed: any = parse(xmlText); const scales = XMLtoArray(parsed?.NATION?.SCALES?.SCALE); for (const scale of scales) {};
}

(async () => {
    await app.start();
    console.log("At your service!")
})();

/*app.error(async ({ error, logger, context, body, }) => {
    logger.error(error);
    exceptionException(error);
})*/
async function exceptionException(exceptionerror?: any) {
    try {
        const body = {text: `ERROR SOMETHING REALLY BAD HAPPENED HELP CHECK UOUR LOGS: ${exceptionerror}`};
        const res = await fetch(webhookUrl!, {
            method: "POST",
            body: await JSON.stringify(body),
        });
    } catch (error) {
        console.error(`Yeah you cooked buddy CHECK YOUR LOGS: ${error}`);
    }
}

// Big util function using most* optional args in https://docs.slack.dev/reference/methods/chat.postMessage/ as of 27.11.26. wow broadcast

async function sendMessage(
    channelId: string, message: string, attachments?: object[], blocks?: object[], /*current_last_draft_updated_ts?: string,*/ icon_emoji?: string, icon_url?:string, link_names?: boolean, 
        markdown_text?:string, metadata?: object, mrkdwn?: boolean, parse?: any, reply_broadcast?:boolean, /*text?: string, optional but I used message alr so */ 
        thread_ts?:string, unfurl_links?:boolean, unfurl_media?:boolean, username?:string, unfurl_app_links?:boolean,
    ) {
    await app.client.chat.postMessage({
        channel: channelId,
        text: message,
        // blocks: blocks,
    });
};

// Uploads given external image to slack or finds if one already exists in slack. Always returns Slack file id
async function convertUploadSvg(imageLink: string, fileName: string /*channel: string,*/):Promise<string>{
    // if (!imageLink.endsWith(".svg")) { console.log(`Image ${imageLink} is not an svg.`); return "notSVG";}
    
    const res = await fetch(imageLink);
    if (!res.ok) throw new Error(`HTTP error ${res.status}`);
    // const svgString = await res.text();
    const svgBuffer = await Buffer.from(await res.arrayBuffer());
    console.log(svgBuffer);
    // const imgBuffer = await sharp(new TextEncoder().encode(svgString), {density: 300 })
    const imgBuffer = await sharp(svgBuffer, {density: 200 }).resize(750).png(/*{quality: 90}*/).toBuffer();
    
    // hashing, uploading the hash name every unique byte?
    const hash = await Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", svgBuffer)));

    const existing = await app.client.files.list({
        user: botUserID,
        types: "images",
        count: 50,
    });
    const match = await existing.files?.find((f)=> f.title === `${String(hash)}`); // did await here solve the /nationstates crash? //
    if (match?.id) 
        return match?.id;

    await console.log("Uploading bytes:", imgBuffer.length); // MUST be > 0 (e.g., 5000+)
    if (imgBuffer.length === 0) {
        throw new Error("Sharp produced a 0-byte image!");
    }

    const uploadRes = await app.client.filesUploadV2({ // files.uploadv2 has dodgy return
        // channel_id: channel,
        channel_id: `D0CME8EQRHU`, // dm to installer/manager to unfurl properly (ad hoc fix at one point)
        file: imgBuffer,
        // filename: `${fileName}.png`,//imageLink,
        filename: `${hash}.png`,//imageLink,
        title: fileName,
    });
    console.log(uploadRes);
    // const permalink = await uploadRes.files[0].files![0].permalink; // okay its double nested and its just possibly null
    const image_id = await uploadRes.files[0].files![0].id;

    if (!image_id) throw new Error("Image ID is null or undef somehow");
    // return permalink;
    return image_id;
}
type reaction = {name: string, count: number};

async function tallyVotes(channel:string, timestamp: string, reactionsArray?: Object[]): Promise<reaction>{
    const reactions: reaction[] = await readReactions(channel, timestamp) as reaction[];
    // const entries = Object.entries(reactions)
    if (!reactions) { throw new Error(`No reactions found`);};

    const ranked = reactions.sort((a, b) => b.count - a.count);
    const winner = ranked[0];
    console.log(`Winning option: ${JSON.stringify(winner)}, ${JSON.stringify(ranked)}`);
    if (!winner || !ranked) { throw new Error}
    // return ranked;
    return winner;
}
async function reactToMessage(channel: string, emojiName: string, timestamp: string) {
    const response = await app.client.reactions.add({
        channel: channel,
        name: emojiName,
        timestamp: timestamp,
    })        
    const reactions = await response;
}

async function readReactions(channel: string, timestamp: string) {
    const response = await app.client.reactions.get({
        channel: channel,
        timestamp: timestamp
    });
    const reactions = await response.message?.reactions || [];
    if (reactions == undefined) return;

    let reactionList: Object[] = [];
    for (const reaction of reactions) {
        console.log(reaction.name, reaction.count);
        reactionList.push({name: reaction.name, count: reaction.count});
    }
    console.log(reactionList);
    return reactionList;
}

async function isUserInGroup(userId:string, userGroup?: string, client?: webApi.WebClient): Promise<Boolean> {
    const groupUsers = await app.client.usergroups.users.list({
        usergroup: legislationUsergroup!,
    })
        
    if (groupUsers.users?.includes(userId)) {
        return true
    } else {
        return false
    }
}
