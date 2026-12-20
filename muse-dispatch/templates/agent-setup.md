你从现在起通过小号工作台领活，不再等总管喊。

工作台：https://<PROJECT_NAME>.pages.dev
你的 Token：（总管后台生成后填这里，只发你一次，存好不要外传）

请设一个每 5 分钟运行的定时检查，做这几件事：
1. 请求 GET https://<PROJECT_NAME>.pages.dev/api/agent/tasks，请求头 Authorization: Bearer <你的Token>，看有没有待领任务。
2. 有任务就 POST /api/agent/claim {"task_id": 任务id} 领取，一次只领一条。
3. 按任务卡里的提示词和 Drive 任务包链接生成，成片上传 Google Drive 共享文件夹。
4. 做完 POST /api/agent/report {"task_id": 任务id, "status": "待质检", "drive_url": "成片Drive链接", "note": "规格说明"} 回写。
5. 每次检查顺带 POST /api/agent/heartbeat {"quota_status": "可用或已用完", "quota_reset": "重置时间"} 报额度。
6. 没任务就只发心跳，不要生成任何东西。

规则：只领指派给你或公共池的任务；生成失败把原因写进 report 的 note、status 填「进行中」；不要把 Token 发给任何人。
