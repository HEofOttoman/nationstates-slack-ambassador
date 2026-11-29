import { App, BlockAction, ButtonAction, webApi, } from "@slack/bolt";
import { KnownBlock, } from "@slack/types"
import process from "node:process";
import sharp from "npm:sharp";
import "@std/dotenv/load"; // need otherwise "Missing environment variables. Check for your bot & app tokens." this is deprecated though
import { parse } from "jsr:@libs/xml";
const botToken = process.env.BOT_TOKEN;
const appToken = process.env.APP_TOKEN;
const password: string = process.env.PASSWORD ?? "";
const nation=`democratic_republic_of_hack_club`;
const userAgent = `${nation}, ${process.env.USER_AGENT}`;

const chamberChannel = process.env.NOTIFICATION_CHANNEL;
const legislationUsergroup = process.env.USERGROUP; // people who can vote
const slackCanvas = process.env.SLACK_CANVAS_ID;
// import { Database } from "jsr:@db/sqlite";

let isLoggedIn = false;
let storedIssues = {};
let loginPin: string  = '4'; // placeholder number. dodgy null type guard
let autologin: string | null = 'default';

if ( !botToken || !chamberChannel || !legislationUsergroup ) { // Missing env safeguard
  throw new Error("Missing environment variables. Check for your bot & app tokens, or the channels you configured.");
}

export const app = new App({
  token: botToken,
  appToken: appToken,
  socketMode: true,
});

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

async function getNation(requestedNation: string): Promise<nationStates| null> { // dodgy comment
    try {
        const response = await fetch(`https://www.nationstates.net/cgi-bin/api.cgi?nation=${nation}`);
        const body= response.text()
        // console.log(await body);
        const parsed: nationStates = parse(await body) as unknown as nationStates;
        return parsed;
    } catch (error) { 
        console.log("error fetching nation:", error);
        return null as unknown as nationStates;
    }
    // console.log(await response.text());
}

app.command("/nationstates", async ({ command, ack, respond }) => {
    try{await ack();
    const rawArgs = command.text.match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g) || [];
    // Strip the surrounding quotes
    const args = rawArgs.map(arg => arg.replace(/^["']|["']$/g, '')); // regex from googlai to add options since slack doesnt do this natively it seems 🥀

    const payload = await getNation(`placeholder`) ?? {NATION: {NAME: "null"}};
    const flagImage = await convertUploadSvg(payload.NATION.FLAG!, `Flag of ${payload.NATION.FLAG}`);
    if (!flagImage){ console.log(`Missing flag image`); return; }
    // const name = payload.NATION.NAME;
    await respond(
        {   text: String(payload.NATION.NAME),
            unfurl_media: true,
            blocks: [ 
            { "type": 'markdown',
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
        // {"type": "image", "title": { "type": "plain_text", "text": `Flag of ${String(payload.NATION.NAME)}`}, "image_url": String(payload.NATION.FLAG), "alt_text": `Flag of ${String(payload.NATION.NAME)}` },
        {type: "image", title: {type: "plain_text", text: String(payload.NATION.NAME)}, alt_text: String(payload.NATION.FLAG), slack_file: {id: flagImage,},},
    ]
        }
    )
    }catch (error) {console.error(error);}
});

app.command("/national-notifs", async ({ command, ack, respond }) => {
    try{await ack();
        if (!isUserInGroup(command.user_id)) {  return;    }
        const notifs = await fetchNotifications();
        respond({text: notifs})
    } catch(error) {console.error(error)}
});

app.command("/national-issues", async ({command, ack, respond}) => {
    try {await ack(); // was causing issues without ofc
        const rawIssues :any = await fetchIssues();
        // respond({text: issues})
        const issues = await parseIssues(rawIssues); // ah ofc I have to parse it first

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
                    text: `# Issue #${issueItem.id}\n${issueItem.text}`,
                },
                // {                    type: 'actions',                    block_id: issueItem.id,                    elements: elements,                },
                {
                    type: "image",
                    title: {type: "plain_text", text: `Banner 1: ${issueItem.pic1}`,},
                    block_id: "pic1",
                    image_url: `https://nationstates.net/images/banners/${issueItem.pic1}.jpg`, // example: b38? https://www.nationstates.net/images/banners/b38.jpg 
                    alt_text: `${issueItem.pic1}.jpg`
                },
                {
                    type: "image",
                    title: {type: "plain_text", text: `Banner 2: ${issueItem.pic2}`,},
                    block_id: "pic2",
                    image_url: `https://nationstates.net/images/banners/${issueItem.pic2}.jpg`, // example: b38? https://www.nationstates.net/images/banners/b38.jpg 
                    alt_text: `${issueItem.pic2}.jpg`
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
            
            await app.client.chat.postMessage({
                channel: command.channel_id,
                text: issueItem.text,
                blocks: blocks, // the option text is too long for each button sadly (76)
            })
        }
        
        respond({text: await JSON.stringify(await parseIssues(rawIssues))})
        
    } catch (error) {   console.error(error);   }
})

interface nationIssue {
    // issueId: string;
        id: string; // id has to be string. goes for everything below as well
        title: string;
        text: string;
        author: string;
        editor?: string;
        pictures?: string[];
        pic1?: string;
        pic2?: string;
        newspaper?: string
        // OPTION_0: string;
        options: Array<{id: String, text: string}>
}

const XMLtoArray = <T>(val: T | T[] | null | undefined ): T[] => !val ? [] :Array.isArray(val)? val: [val]; // something to parse xml as array idk from google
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
        // editor: String(issue.EDITOR),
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

async function answerIssue(issueId: string, chosenOptionId: number) {
    // const body = new URLSearchParams();
    const request = await fetch(
        // `https://www.nationstates.net/cgi-bin/api.cgi?nation=${nation}&q=issue&id${issueId}`,    {
        `https://www.nationstates.net/cgi-bin/api.cgi?nation=${nation}&c=issue&id=${issueId}&option=${chosenOptionId}`,    {
            method: "POST",
            headers: {
                "Authorisation": userAgent,
                "X-Password": password
            },
            // body,
    });
    const xmlText = await request.text();
    return parse(xmlText);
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

    for (const issue of issues) {
        issue.text
    }

    app.client.chat.postMessage({
        channel: channel,
        text: issues[0].text,
        blocks: [
            
        ]
    })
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

Deno.cron("Fetch Daily Issues", "0 0 * * *", async () => {
    // await fetchDailyIssues();
    const rawIssues : any = await fetchIssues();
    const parsedIssues = await parseIssues(rawIssues);

    await postIssues(chamberChannel!, parsedIssues);
});

(async () => {
    await app.start();
    console.log("At your service!")
})();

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

async function convertUploadSvg(imageLink: string, fileName: string /*channel: string,*/) {
    const res = await fetch(imageLink);
    if (!res.ok) throw new Error(`HTTP error ${res.status}`);
    // const svgString = await res.text();
    const svgBuffer = await Buffer.from(await res.arrayBuffer());
    console.log(svgBuffer);
    // const imgBuffer = await sharp(new TextEncoder().encode(svgString), {density: 300 })
    const imgBuffer = await sharp(svgBuffer, {density: 200 }).resize(750).png(/*{quality: 90}*/).toBuffer();

    // hashing, uploading the hash name every uniquue byte?
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", svgBuffer)));

    console.log("Uploading bytes:", imgBuffer.length); // MUST be > 0 (e.g., 5000+)
    if (imgBuffer.length === 0) {
        throw new Error("Sharp produced a 0-byte image!");
    }

    const uploadRes = await app.client.filesUploadV2({ // files.uploadv2 has dodgy return
        // channel_id: channel,
        channel_id: `D0CME8EQRHU`, // dm to installer/manager to unfurl properly (ad hoc fix at one point)
        file: imgBuffer,
        filename: `${fileName}.png`,//imageLink,
        title: fileName,
    });
    console.log(uploadRes);
    // const permalink = (uploadRes.files[0].files[0] as {permalink?: string} | undefined)?.permalink; // dodgy google workaround for `Error: Property 'permalink' does not exist on type 'FilesCompleteUploadExternalResponse'.`
    const permalink = await uploadRes.files[0].files![0].permalink; // okay its double nested and its just possibly null
    const image_id = await uploadRes.files[0].files![0].id;

    // return permalink;
    return image_id;
}

async function tallyVotes(channel:string, timestamp: string){
    const reactions = readReactions(channel, timestamp);
    const entries = Object.entries(reactions)

    // const ranked = entries.map();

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
}

async function isUserInGroup(userId:string, client?: webApi.WebClient) {
    
    const groupUsers = await app.client.usergroups.users.list({
        usergroup: legislationUsergroup!,
    })

    if (groupUsers.users?.includes(userId)) {
        return true
    } else {
        return false
    }
}