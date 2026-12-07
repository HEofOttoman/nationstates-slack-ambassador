<!-- # nationstates-slack-ambassador
![hc flag](<hc-flag-standalone.svg>) -->
<div align="center">
<h1>Nationstates Slack Ambassador</h1>
<h3>Ambassador Orpheus.</h3>
<img src="https://cdn.hackclub.com/01a25050-daa1-726d-9b13-d56aef0bb521/Ambassador%20Orpheus.png">
</div>

> ![INFO]
> Due to the existence of private commands, each deployment of this bot can only be used to mange ONE nation!

A bot to manage a nationstates.net nation from a slack channel, and vote on issues as a group.

## Features
- `/nationstates <insert_name_here_no_spaces>` looks up information about a requested Nationstates nation.
- `/national-notifs` fetches the amount of notifications you havw
- `/national-issues` debugging admin command to force the current issues to be posted and initiate the voting and answer cycle.
- Timed issue fetch on a cronjob every ~6 hours to post to designated notificatioms channel
    - Allows users in a configured usergroup to vote on issues
- Slack formatted messages for all command responses

## Deployment
This is how you'd start your own instance to manage your own nation!
1. Copy `.env.example`, and rename to `.env` and add your tokens & IDs. See configuration section on what you need to add.
2. Run the bot: `deno run -A bot.ts`
3. Deploy service on systemd with a symlink to the repo, something like
    ```
    sudo ln -s /nationstates-slack-ambassador/ambassador.service /etc/systemd/system/ambassador.service
    ```

### Configuration
See `.env.example`, but these are the values that can be configured, most of them necessary.
- **BOT_TOKEN=xoxb-...** REQUIRED
- **APP_TOKEN=xapp-...** REQUIRED
- PASSWORD= Nationstates Password, REQUIRED
- USER_AGENT=nationstates-slack-ambassador/1.0 The version of the script you are running this for, not strictly required as of now. Rename it as the name of your nation!
- WEBHOOK=https://hooks.slack.com/services/... The webhook url. Used for quick alerts/notifs
- USERGROUP=S.....  The usergroup to notify/allow voting. Parliamentarians etc. Required. 
- NOTIFICATION_CHANNEL=C..... The channel to post most (if not all) notifications in. Should be equal to webhook.
- SLACK_CANVAS_ID=F.......... The canvas for the primary configured nation. Not necessary.

~~maybe I should use the nsNodeApi...~~

## Credits
- Max Barry for making such an endearing game!
- Jolly for making dolly
- A lot of google ai (agentic tabs)


<img src="hc-flag-standalone.svg">
