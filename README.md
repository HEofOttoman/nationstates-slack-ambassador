<!-- # nationstates-slack-ambassador
![hc flag](<hc-flag-standalone.svg>) -->
<div align="center">
<img src="hc-flag-standalone.svg">
<h1>Nationstates Slack Ambassador</h1>
</div>
Ambassador Orpheus. 

A bot to manage a nationstates.net nation from a slack channel, and vote on issues as a group.

> ![INFO]
> Due to the existence of private commands, each deployment of this bot can ONLY be used for one nation!
*What is `webidl.util.markAsUncloneable is not a function    webidl.util.markAsUncloneable(this)` 🥀*

## Features
- `/nationstates <insert_name_here_no_spaces>` looks up information about a requested Nationstates nation.
- `/national-notifs` fetches the amount of notifications you havw
- `/national-issues` debugging admin command to force the current issues to be posted and initiate the voting and answer cycle.
- Timed issue fetch on a cronjob every ~6 hours to post to designated notificatioms channel
    - Allows users in a configured usergroup to vote on issues
- Slack formatted messages for all command responses

## Deployment
This is how you'd start your own instance to manage your own nation!
1. yes. copy .env.example, rename to .env and add your tokens & IDs.
2. deno (help)
3. service on systemd

maybe I should use the nsNodeApi...

## Credits
- Max Barry for making such an endearing game!
- Jolly for making dolly
- A lot of google ai (agentic tabs)
