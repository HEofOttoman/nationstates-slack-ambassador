/*
Headers, big text.
*/

// const markdown = {
export async function buildMarkdownBlocks(heading1?: string, heading2?:string, heading3?:string, payloadText?:string, imageLink?:string, ) {
    header: {
        type:"plain_text"
        text:heading1
        level: 1
    }
    blocks: [
        /*
        {"type": "image", "title": { "type": "plain_text", "text": `Flag of ${String(payload.NATION.NAME)}`}, "image_url": String(payload.NATION.FLAG), "alt_text": `Flag of ${String(payload.NATION.NAME)}` },
        */
        {
            "type": "markdown",
            "text": payloadText
        },
        ]
};