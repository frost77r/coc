# Clash of Clans 官方 API 请求与返回示例汇总

> 适用范围：Supercell 国际服 Clash of Clans 官方 Developer API。  
> 基础地址：`https://api.clashofclans.com/v1`  
> 鉴权方式：HTTP Header `Authorization: Bearer <COC_API_KEY>`  
> 注意：玩家标签、部落标签、战争标签中的 `#` 在 URL path 中需要编码为 `%23`，例如 `#G0UQ9R2UP` 应写作 `%23G0UQ9R2UP`。

---

## 0. 通用请求格式

### cURL 示例

```bash
curl -X GET "https://api.clashofclans.com/v1/players/%23G0UQ9R2UP" \
  -H "Authorization: Bearer YOUR_COC_API_KEY" \
  -H "Accept: application/json"
```

### Node.js 代理请求示例

```js
const https = require('https');

function requestClash(path, apiKey) {
  return new Promise((resolve, reject) => {
    const req = https.request({
      hostname: 'api.clashofclans.com',
      path: `/v1${path}`,
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json'
      },
      timeout: 15000
    }, (res) => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', c => raw += c);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(raw) });
        } catch (e) {
          resolve({ status: res.statusCode, raw });
        }
      });
    });

    req.on('error', reject);
    req.end();
  });
}
```

### 常见错误返回示例

```json
{
  "reason": "accessDenied.invalidIp",
  "message": "Invalid authorization: API key does not allow access from this IP address."
}
```

```json
{
  "reason": "notFound",
  "message": "Not found with tag #XXXX"
}
```

---

# 1. 玩家 API

## 1.1 获取玩家资料

### Endpoint

```http
GET /players/{playerTag}
```

### 请求示例

```bash
curl "https://api.clashofclans.com/v1/players/%23G0UQ9R2UP" \
  -H "Authorization: Bearer YOUR_COC_API_KEY"
```

### 返回数据示例

```json
{
  "tag": "#G0UQ9R2UP",
  "name": "Frost",
  "townHallLevel": 18,
  "expLevel": 178,
  "trophies": 119,
  "bestTrophies": 5791,
  "warStars": 1099,
  "attackWins": 2,
  "defenseWins": 0,
  "builderHallLevel": 10,
  "builderBaseTrophies": 2512,
  "role": "member",
  "warPreference": "in",
  "donations": 54,
  "donationsReceived": 860,
  "clan": {
    "tag": "#2Q9000029",
    "name": "花醉霜寒醉南城",
    "clanLevel": 19,
    "badgeUrls": {
      "small": "https://api-assets.clashofclans.com/badges/70/example.png",
      "medium": "https://api-assets.clashofclans.com/badges/200/example.png",
      "large": "https://api-assets.clashofclans.com/badges/512/example.png"
    }
  },
  "league": {
    "id": 29000022,
    "name": "Legend League",
    "iconUrls": {
      "small": "https://api-assets.clashofclans.com/leagues/72/example.png",
      "tiny": "https://api-assets.clashofclans.com/leagues/36/example.png",
      "medium": "https://api-assets.clashofclans.com/leagues/288/example.png"
    }
  },
  "heroes": [
    {
      "name": "Barbarian King",
      "level": 94,
      "maxLevel": 105,
      "village": "home"
    },
    {
      "name": "Archer Queen",
      "level": 105,
      "maxLevel": 105,
      "village": "home"
    }
  ],
  "troops": [
    {
      "name": "Barbarian",
      "level": 12,
      "maxLevel": 12,
      "village": "home"
    }
  ],
  "spells": [
    {
      "name": "Lightning Spell",
      "level": 12,
      "maxLevel": 12,
      "village": "home"
    }
  ],
  "achievements": [
    {
      "name": "Sweet Victory!",
      "stars": 3,
      "value": 5791,
      "target": 1250,
      "info": "Achieve a total of 1250 trophies in Multiplayer battles",
      "completionInfo": "Trophy record: 5791",
      "village": "home"
    }
  ]
}
```

### 典型用途

- 玩家绑定
- 自动读取大本等级、奖杯、英雄等级
- 报名系统自动校验玩家基础数据
- 成员活跃度分析

---

## 1.2 验证玩家 API Token

### Endpoint

```http
POST /players/{playerTag}/verifytoken
```

### 请求示例

```bash
curl -X POST "https://api.clashofclans.com/v1/players/%23G0UQ9R2UP/verifytoken" \
  -H "Authorization: Bearer YOUR_COC_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"token":"PLAYER_API_TOKEN"}'
```

### 请求体示例

```json
{
  "token": "PLAYER_API_TOKEN"
}
```

### 返回数据示例

```json
{
  "tag": "#G0UQ9R2UP",
  "token": "PLAYER_API_TOKEN",
  "status": "ok"
}
```

### Token 错误示例

```json
{
  "tag": "#G0UQ9R2UP",
  "token": "PLAYER_API_TOKEN",
  "status": "invalid"
}
```

### 典型用途

- 验证当前微信用户是否拥有该 COC 玩家账号
- 管理员身份校验
- 部落首领/副首领绑定审核

---

# 2. 部落 API

## 2.1 搜索部落

### Endpoint

```http
GET /clans
```

### 常用查询参数

| 参数 | 说明 |
|---|---|
| `name` | 部落名关键词 |
| `warFrequency` | 战争频率 |
| `locationId` | 地区 ID |
| `minMembers` | 最少成员数 |
| `maxMembers` | 最多成员数 |
| `minClanPoints` | 最低部落积分 |
| `minClanLevel` | 最低部落等级 |
| `limit` | 返回数量 |
| `after` | 分页游标 |
| `before` | 分页游标 |
| `labelIds` | 部落标签 ID |

### 请求示例

```bash
curl "https://api.clashofclans.com/v1/clans?name=Frost&minClanLevel=10&limit=10" \
  -H "Authorization: Bearer YOUR_COC_API_KEY"
```

### 返回数据示例

```json
{
  "items": [
    {
      "tag": "#2Q9000029",
      "name": "花醉霜寒醉南城",
      "type": "inviteOnly",
      "badgeUrls": {
        "small": "https://api-assets.clashofclans.com/badges/70/example.png",
        "medium": "https://api-assets.clashofclans.com/badges/200/example.png",
        "large": "https://api-assets.clashofclans.com/badges/512/example.png"
      },
      "clanLevel": 19,
      "clanPoints": 42000,
      "clanBuilderBasePoints": 35000,
      "members": 48,
      "location": {
        "id": 32000038,
        "name": "China",
        "isCountry": true,
        "countryCode": "CN"
      },
      "warFrequency": "always",
      "warWinStreak": 3,
      "warWins": 300,
      "warTies": 2,
      "warLosses": 120,
      "warLeague": {
        "id": 48000015,
        "name": "Master League I"
      },
      "requiredTrophies": 3000,
      "labels": [
        {
          "id": 56000000,
          "name": "Clan Wars",
          "iconUrls": {
            "small": "https://api-assets.clashofclans.com/labels/64/example.png",
            "medium": "https://api-assets.clashofclans.com/labels/128/example.png"
          }
        }
      ]
    }
  ],
  "paging": {
    "cursors": {}
  }
}
```

---

## 2.2 获取部落详情

### Endpoint

```http
GET /clans/{clanTag}
```

### 请求示例

```bash
curl "https://api.clashofclans.com/v1/clans/%232Q9000029" \
  -H "Authorization: Bearer YOUR_COC_API_KEY"
```

### 返回数据示例

```json
{
  "tag": "#2Q9000029",
  "name": "花醉霜寒醉南城",
  "type": "inviteOnly",
  "description": "欢迎活跃玩家加入",
  "location": {
    "id": 32000038,
    "name": "China",
    "isCountry": true,
    "countryCode": "CN"
  },
  "badgeUrls": {
    "small": "https://api-assets.clashofclans.com/badges/70/example.png",
    "medium": "https://api-assets.clashofclans.com/badges/200/example.png",
    "large": "https://api-assets.clashofclans.com/badges/512/example.png"
  },
  "clanLevel": 19,
  "clanPoints": 42000,
  "clanBuilderBasePoints": 35000,
  "clanCapitalPoints": 1800,
  "capitalLeague": {
    "id": 85000010,
    "name": "Champion League III"
  },
  "requiredTrophies": 3000,
  "warFrequency": "always",
  "warWinStreak": 3,
  "warWins": 300,
  "warTies": 2,
  "warLosses": 120,
  "isWarLogPublic": true,
  "warLeague": {
    "id": 48000015,
    "name": "Master League I"
  },
  "members": 48,
  "memberList": [
    {
      "tag": "#G0UQ9R2UP",
      "name": "Frost",
      "role": "member",
      "expLevel": 178,
      "league": {
        "id": 29000022,
        "name": "Legend League"
      },
      "trophies": 119,
      "builderBaseTrophies": 2512,
      "clanRank": 1,
      "previousClanRank": 1,
      "donations": 54,
      "donationsReceived": 860
    }
  ]
}
```

---

## 2.3 获取部落成员列表

### Endpoint

```http
GET /clans/{clanTag}/members
```

### 请求示例

```bash
curl "https://api.clashofclans.com/v1/clans/%232Q9000029/members?limit=50" \
  -H "Authorization: Bearer YOUR_COC_API_KEY"
```

### 返回数据示例

```json
{
  "items": [
    {
      "tag": "#G0UQ9R2UP",
      "name": "Frost",
      "role": "member",
      "expLevel": 178,
      "league": {
        "id": 29000022,
        "name": "Legend League",
        "iconUrls": {
          "small": "https://api-assets.clashofclans.com/leagues/72/example.png",
          "tiny": "https://api-assets.clashofclans.com/leagues/36/example.png",
          "medium": "https://api-assets.clashofclans.com/leagues/288/example.png"
        }
      },
      "trophies": 119,
      "builderBaseTrophies": 2512,
      "clanRank": 1,
      "previousClanRank": 1,
      "donations": 54,
      "donationsReceived": 860
    }
  ],
  "paging": {
    "cursors": {}
  }
}
```

---

## 2.4 获取部落战争日志

### Endpoint

```http
GET /clans/{clanTag}/warlog
```

### 请求示例

```bash
curl "https://api.clashofclans.com/v1/clans/%232Q9000029/warlog?limit=10" \
  -H "Authorization: Bearer YOUR_COC_API_KEY"
```

### 返回数据示例

```json
{
  "items": [
    {
      "result": "win",
      "endTime": "20260527T120000.000Z",
      "teamSize": 15,
      "attacksPerMember": 2,
      "clan": {
        "tag": "#2Q9000029",
        "name": "花醉霜寒醉南城",
        "badgeUrls": {
          "small": "https://api-assets.clashofclans.com/badges/70/example.png"
        },
        "clanLevel": 19,
        "attacks": 28,
        "stars": 40,
        "destructionPercentage": 95.3,
        "expEarned": 250
      },
      "opponent": {
        "tag": "#ABC123",
        "name": "Enemy Clan",
        "clanLevel": 18,
        "attacks": 27,
        "stars": 38,
        "destructionPercentage": 91.2
      }
    }
  ],
  "paging": {
    "cursors": {}
  }
}
```

### 注意

如果部落战争日志设置为私密，接口可能返回访问受限。

---

## 2.5 获取当前部落战

### Endpoint

```http
GET /clans/{clanTag}/currentwar
```

### 请求示例

```bash
curl "https://api.clashofclans.com/v1/clans/%232Q9000029/currentwar" \
  -H "Authorization: Bearer YOUR_COC_API_KEY"
```

### 返回数据示例

```json
{
  "state": "inWar",
  "teamSize": 15,
  "attacksPerMember": 2,
  "preparationStartTime": "20260526T120000.000Z",
  "startTime": "20260527T120000.000Z",
  "endTime": "20260528T120000.000Z",
  "clan": {
    "tag": "#2Q9000029",
    "name": "花醉霜寒醉南城",
    "badgeUrls": {
      "small": "https://api-assets.clashofclans.com/badges/70/example.png"
    },
    "clanLevel": 19,
    "attacks": 10,
    "stars": 20,
    "destructionPercentage": 75.5,
    "members": [
      {
        "tag": "#G0UQ9R2UP",
        "name": "Frost",
        "townhallLevel": 18,
        "mapPosition": 1,
        "opponentAttacks": 1,
        "bestOpponentAttack": {
          "attackerTag": "#ENEMY1",
          "defenderTag": "#G0UQ9R2UP",
          "stars": 2,
          "destructionPercentage": 80,
          "order": 1,
          "duration": 120
        },
        "attacks": [
          {
            "attackerTag": "#G0UQ9R2UP",
            "defenderTag": "#ENEMY1",
            "stars": 3,
            "destructionPercentage": 100,
            "order": 2,
            "duration": 150
          }
        ]
      }
    ]
  },
  "opponent": {
    "tag": "#ABC123",
    "name": "Enemy Clan",
    "clanLevel": 18,
    "stars": 18,
    "destructionPercentage": 70.1,
    "members": []
  }
}
```

---

## 2.6 获取当前 CWL 联赛组

### Endpoint

```http
GET /clans/{clanTag}/currentwar/leaguegroup
```

### 请求示例

```bash
curl "https://api.clashofclans.com/v1/clans/%232Q9000029/currentwar/leaguegroup" \
  -H "Authorization: Bearer YOUR_COC_API_KEY"
```

### 返回数据示例

```json
{
  "state": "inWar",
  "season": "2026-05",
  "clans": [
    {
      "tag": "#2Q9000029",
      "name": "花醉霜寒醉南城",
      "clanLevel": 19,
      "badgeUrls": {
        "small": "https://api-assets.clashofclans.com/badges/70/example.png"
      },
      "members": [
        {
          "tag": "#G0UQ9R2UP",
          "name": "Frost",
          "townHallLevel": 18
        }
      ]
    }
  ],
  "rounds": [
    {
      "warTags": [
        "#2ABCWAR1",
        "#2ABCWAR2",
        "#0"
      ]
    }
  ]
}
```

### 注意

- `warTags` 里的 `#0` 通常表示该轮没有对应战争。
- 获取具体 CWL 战争详情需要调用 `/clanwarleagues/wars/{warTag}`。

---

## 2.7 获取部落都城突袭周末记录

### Endpoint

```http
GET /clans/{clanTag}/capitalraidseasons
```

### 请求示例

```bash
curl "https://api.clashofclans.com/v1/clans/%232Q9000029/capitalraidseasons?limit=5" \
  -H "Authorization: Bearer YOUR_COC_API_KEY"
```

### 返回数据示例

```json
{
  "items": [
    {
      "state": "ended",
      "startTime": "20260522T070000.000Z",
      "endTime": "20260525T070000.000Z",
      "capitalTotalLoot": 123456,
      "raidsCompleted": 12,
      "totalAttacks": 260,
      "enemyDistrictsDestroyed": 35,
      "offensiveReward": 1200,
      "defensiveReward": 300,
      "members": [
        {
          "tag": "#G0UQ9R2UP",
          "name": "Frost",
          "attacks": 6,
          "attackLimit": 6,
          "bonusAttackLimit": 1,
          "capitalResourcesLooted": 25000
        }
      ],
      "attackLog": [
        {
          "defender": {
            "tag": "#ENEMYCLAN",
            "name": "Enemy Capital",
            "level": 10,
            "badgeUrls": {
              "small": "https://api-assets.clashofclans.com/badges/70/example.png"
            }
          },
          "attackCount": 20,
          "districtCount": 7,
          "districtsDestroyed": 6,
          "districts": [
            {
              "id": 70000000,
              "name": "Capital Peak",
              "districtHallLevel": 10,
              "destructionPercent": 100,
              "stars": 3,
              "attackCount": 4,
              "totalLooted": 5000
            }
          ]
        }
      ],
      "defenseLog": []
    }
  ],
  "paging": {
    "cursors": {}
  }
}
```

---

# 3. CWL 部落联赛 API

## 3.1 获取某场 CWL 战争详情

### Endpoint

```http
GET /clanwarleagues/wars/{warTag}
```

### 请求示例

```bash
curl "https://api.clashofclans.com/v1/clanwarleagues/wars/%232ABCWAR1" \
  -H "Authorization: Bearer YOUR_COC_API_KEY"
```

### 返回数据示例

```json
{
  "state": "inWar",
  "season": "2026-05",
  "teamSize": 15,
  "preparationStartTime": "20260526T120000.000Z",
  "startTime": "20260527T120000.000Z",
  "endTime": "20260528T120000.000Z",
  "clan": {
    "tag": "#2Q9000029",
    "name": "花醉霜寒醉南城",
    "clanLevel": 19,
    "attacks": 10,
    "stars": 20,
    "destructionPercentage": 75.5,
    "members": [
      {
        "tag": "#G0UQ9R2UP",
        "name": "Frost",
        "townhallLevel": 18,
        "mapPosition": 1,
        "attacks": [
          {
            "attackerTag": "#G0UQ9R2UP",
            "defenderTag": "#ENEMY1",
            "stars": 3,
            "destructionPercentage": 100,
            "order": 1,
            "duration": 150
          }
        ]
      }
    ]
  },
  "opponent": {
    "tag": "#ENEMYCLAN",
    "name": "Enemy Clan",
    "clanLevel": 18,
    "stars": 18,
    "destructionPercentage": 70.1,
    "members": []
  }
}
```

---

# 4. 地区与排行榜 API

## 4.1 获取地区列表

### Endpoint

```http
GET /locations
```

### 请求示例

```bash
curl "https://api.clashofclans.com/v1/locations?limit=50" \
  -H "Authorization: Bearer YOUR_COC_API_KEY"
```

### 返回数据示例

```json
{
  "items": [
    {
      "id": 32000038,
      "name": "China",
      "isCountry": true,
      "countryCode": "CN"
    },
    {
      "id": 32000249,
      "name": "International",
      "isCountry": false
    }
  ],
  "paging": {
    "cursors": {}
  }
}
```

---

## 4.2 获取指定地区信息

### Endpoint

```http
GET /locations/{locationId}
```

### 请求示例

```bash
curl "https://api.clashofclans.com/v1/locations/32000038" \
  -H "Authorization: Bearer YOUR_COC_API_KEY"
```

### 返回数据示例

```json
{
  "id": 32000038,
  "name": "China",
  "isCountry": true,
  "countryCode": "CN"
}
```

---

## 4.3 获取地区部落排行榜

### Endpoint

```http
GET /locations/{locationId}/rankings/clans
```

### 请求示例

```bash
curl "https://api.clashofclans.com/v1/locations/32000038/rankings/clans?limit=10" \
  -H "Authorization: Bearer YOUR_COC_API_KEY"
```

### 返回数据示例

```json
{
  "items": [
    {
      "tag": "#CLANTAG",
      "name": "Top Clan",
      "location": {
        "id": 32000038,
        "name": "China",
        "isCountry": true,
        "countryCode": "CN"
      },
      "badgeUrls": {
        "small": "https://api-assets.clashofclans.com/badges/70/example.png"
      },
      "clanLevel": 25,
      "members": 50,
      "clanPoints": 60000,
      "rank": 1,
      "previousRank": 2
    }
  ],
  "paging": {
    "cursors": {}
  }
}
```

---

## 4.4 获取地区玩家排行榜

### Endpoint

```http
GET /locations/{locationId}/rankings/players
```

### 请求示例

```bash
curl "https://api.clashofclans.com/v1/locations/32000038/rankings/players?limit=10" \
  -H "Authorization: Bearer YOUR_COC_API_KEY"
```

### 返回数据示例

```json
{
  "items": [
    {
      "tag": "#PLAYERTAG",
      "name": "Top Player",
      "expLevel": 250,
      "trophies": 6500,
      "rank": 1,
      "previousRank": 3,
      "clan": {
        "tag": "#CLANTAG",
        "name": "Top Clan",
        "badgeUrls": {
          "small": "https://api-assets.clashofclans.com/badges/70/example.png"
        }
      },
      "league": {
        "id": 29000022,
        "name": "Legend League"
      }
    }
  ],
  "paging": {
    "cursors": {}
  }
}
```

---

## 4.5 获取地区建筑大师部落排行榜

### Endpoint

```http
GET /locations/{locationId}/rankings/clans-builder-base
```

### 请求示例

```bash
curl "https://api.clashofclans.com/v1/locations/32000038/rankings/clans-builder-base?limit=10" \
  -H "Authorization: Bearer YOUR_COC_API_KEY"
```

### 返回数据示例

```json
{
  "items": [
    {
      "tag": "#CLANTAG",
      "name": "Builder Clan",
      "clanLevel": 20,
      "members": 50,
      "clanBuilderBasePoints": 50000,
      "rank": 1,
      "previousRank": 1,
      "badgeUrls": {
        "small": "https://api-assets.clashofclans.com/badges/70/example.png"
      }
    }
  ],
  "paging": {
    "cursors": {}
  }
}
```

---

## 4.6 获取地区建筑大师玩家排行榜

### Endpoint

```http
GET /locations/{locationId}/rankings/players-builder-base
```

### 请求示例

```bash
curl "https://api.clashofclans.com/v1/locations/32000038/rankings/players-builder-base?limit=10" \
  -H "Authorization: Bearer YOUR_COC_API_KEY"
```

### 返回数据示例

```json
{
  "items": [
    {
      "tag": "#PLAYERTAG",
      "name": "Builder Player",
      "expLevel": 200,
      "builderBaseTrophies": 6000,
      "rank": 1,
      "previousRank": 2,
      "clan": {
        "tag": "#CLANTAG",
        "name": "Builder Clan"
      }
    }
  ],
  "paging": {
    "cursors": {}
  }
}
```

---

## 4.7 获取地区部落都城排行榜

### Endpoint

```http
GET /locations/{locationId}/rankings/capitals
```

### 请求示例

```bash
curl "https://api.clashofclans.com/v1/locations/32000038/rankings/capitals?limit=10" \
  -H "Authorization: Bearer YOUR_COC_API_KEY"
```

### 返回数据示例

```json
{
  "items": [
    {
      "tag": "#CLANTAG",
      "name": "Capital Clan",
      "clanCapitalPoints": 5000,
      "clanLevel": 25,
      "members": 50,
      "rank": 1,
      "previousRank": 1,
      "badgeUrls": {
        "small": "https://api-assets.clashofclans.com/badges/70/example.png"
      }
    }
  ],
  "paging": {
    "cursors": {}
  }
}
```

---

# 5. 联赛 API

## 5.1 获取普通联赛列表

### Endpoint

```http
GET /leagues
```

### 请求示例

```bash
curl "https://api.clashofclans.com/v1/leagues" \
  -H "Authorization: Bearer YOUR_COC_API_KEY"
```

### 返回数据示例

```json
{
  "items": [
    {
      "id": 29000022,
      "name": "Legend League",
      "iconUrls": {
        "small": "https://api-assets.clashofclans.com/leagues/72/example.png",
        "tiny": "https://api-assets.clashofclans.com/leagues/36/example.png",
        "medium": "https://api-assets.clashofclans.com/leagues/288/example.png"
      }
    }
  ],
  "paging": {
    "cursors": {}
  }
}
```

---

## 5.2 获取指定普通联赛

### Endpoint

```http
GET /leagues/{leagueId}
```

### 请求示例

```bash
curl "https://api.clashofclans.com/v1/leagues/29000022" \
  -H "Authorization: Bearer YOUR_COC_API_KEY"
```

### 返回数据示例

```json
{
  "id": 29000022,
  "name": "Legend League",
  "iconUrls": {
    "small": "https://api-assets.clashofclans.com/leagues/72/example.png",
    "tiny": "https://api-assets.clashofclans.com/leagues/36/example.png",
    "medium": "https://api-assets.clashofclans.com/leagues/288/example.png"
  }
}
```

---

## 5.3 获取联赛赛季列表

### Endpoint

```http
GET /leagues/{leagueId}/seasons
```

### 请求示例

```bash
curl "https://api.clashofclans.com/v1/leagues/29000022/seasons" \
  -H "Authorization: Bearer YOUR_COC_API_KEY"
```

### 返回数据示例

```json
{
  "items": [
    {
      "id": "2026-05"
    },
    {
      "id": "2026-04"
    }
  ],
  "paging": {
    "cursors": {}
  }
}
```

---

## 5.4 获取联赛赛季排名

### Endpoint

```http
GET /leagues/{leagueId}/seasons/{seasonId}
```

### 请求示例

```bash
curl "https://api.clashofclans.com/v1/leagues/29000022/seasons/2026-05?limit=10" \
  -H "Authorization: Bearer YOUR_COC_API_KEY"
```

### 返回数据示例

```json
{
  "items": [
    {
      "tag": "#PLAYERTAG",
      "name": "Top Legend",
      "expLevel": 300,
      "trophies": 6500,
      "attackWins": 400,
      "defenseWins": 30,
      "rank": 1,
      "clan": {
        "tag": "#CLANTAG",
        "name": "Top Clan"
      }
    }
  ],
  "paging": {
    "cursors": {}
  }
}
```

---

## 5.5 获取战争联赛列表

### Endpoint

```http
GET /warleagues
```

### 请求示例

```bash
curl "https://api.clashofclans.com/v1/warleagues" \
  -H "Authorization: Bearer YOUR_COC_API_KEY"
```

### 返回数据示例

```json
{
  "items": [
    {
      "id": 48000015,
      "name": "Master League I"
    }
  ],
  "paging": {
    "cursors": {}
  }
}
```

---

## 5.6 获取指定战争联赛

### Endpoint

```http
GET /warleagues/{leagueId}
```

### 请求示例

```bash
curl "https://api.clashofclans.com/v1/warleagues/48000015" \
  -H "Authorization: Bearer YOUR_COC_API_KEY"
```

### 返回数据示例

```json
{
  "id": 48000015,
  "name": "Master League I"
}
```

---

## 5.7 获取部落都城联赛列表

### Endpoint

```http
GET /capitalleagues
```

### 请求示例

```bash
curl "https://api.clashofclans.com/v1/capitalleagues" \
  -H "Authorization: Bearer YOUR_COC_API_KEY"
```

### 返回数据示例

```json
{
  "items": [
    {
      "id": 85000010,
      "name": "Champion League III"
    }
  ],
  "paging": {
    "cursors": {}
  }
}
```

---

## 5.8 获取指定部落都城联赛

### Endpoint

```http
GET /capitalleagues/{leagueId}
```

### 请求示例

```bash
curl "https://api.clashofclans.com/v1/capitalleagues/85000010" \
  -H "Authorization: Bearer YOUR_COC_API_KEY"
```

### 返回数据示例

```json
{
  "id": 85000010,
  "name": "Champion League III"
}
```

---

## 5.9 获取建筑大师基地联赛列表

### Endpoint

```http
GET /builderbaseleagues
```

### 请求示例

```bash
curl "https://api.clashofclans.com/v1/builderbaseleagues" \
  -H "Authorization: Bearer YOUR_COC_API_KEY"
```

### 返回数据示例

```json
{
  "items": [
    {
      "id": 44000022,
      "name": "Brass League I"
    }
  ],
  "paging": {
    "cursors": {}
  }
}
```

---

## 5.10 获取指定建筑大师基地联赛

### Endpoint

```http
GET /builderbaseleagues/{leagueId}
```

### 请求示例

```bash
curl "https://api.clashofclans.com/v1/builderbaseleagues/44000022" \
  -H "Authorization: Bearer YOUR_COC_API_KEY"
```

### 返回数据示例

```json
{
  "id": 44000022,
  "name": "Brass League I"
}
```

---

# 6. 标签 API

## 6.1 获取部落标签列表

### Endpoint

```http
GET /labels/clans
```

### 请求示例

```bash
curl "https://api.clashofclans.com/v1/labels/clans" \
  -H "Authorization: Bearer YOUR_COC_API_KEY"
```

### 返回数据示例

```json
{
  "items": [
    {
      "id": 56000000,
      "name": "Clan Wars",
      "iconUrls": {
        "small": "https://api-assets.clashofclans.com/labels/64/example.png",
        "medium": "https://api-assets.clashofclans.com/labels/128/example.png"
      }
    }
  ],
  "paging": {
    "cursors": {}
  }
}
```

---

## 6.2 获取玩家标签列表

### Endpoint

```http
GET /labels/players
```

### 请求示例

```bash
curl "https://api.clashofclans.com/v1/labels/players" \
  -H "Authorization: Bearer YOUR_COC_API_KEY"
```

### 返回数据示例

```json
{
  "items": [
    {
      "id": 57000000,
      "name": "Clan Wars",
      "iconUrls": {
        "small": "https://api-assets.clashofclans.com/labels/64/example.png",
        "medium": "https://api-assets.clashofclans.com/labels/128/example.png"
      }
    }
  ],
  "paging": {
    "cursors": {}
  }
}
```

---

# 7. 黄金令牌 API

## 7.1 获取当前黄金令牌赛季

### Endpoint

```http
GET /goldpass/seasons/current
```

### 请求示例

```bash
curl "https://api.clashofclans.com/v1/goldpass/seasons/current" \
  -H "Authorization: Bearer YOUR_COC_API_KEY"
```

### 返回数据示例

```json
{
  "startTime": "20260501T080000.000Z",
  "endTime": "20260601T080000.000Z"
}
```

---

# 8. 建议封装成你项目里的 action

你可以在 `cocApiService` 或代理服务里封装这些 action：

| action | 官方 endpoint | 说明 |
|---|---|---|
| `getPlayer` | `GET /players/{playerTag}` | 获取玩家资料 |
| `verifyToken` | `POST /players/{playerTag}/verifytoken` | 验证玩家 API Token |
| `searchClans` | `GET /clans` | 搜索部落 |
| `getClan` | `GET /clans/{clanTag}` | 获取部落详情 |
| `getMembers` | `GET /clans/{clanTag}/members` | 获取部落成员 |
| `getWarLog` | `GET /clans/{clanTag}/warlog` | 获取战争日志 |
| `getCurrentWar` | `GET /clans/{clanTag}/currentwar` | 获取当前部落战 |
| `getLeagueGroup` | `GET /clans/{clanTag}/currentwar/leaguegroup` | 获取 CWL 小组 |
| `getLeagueWar` | `GET /clanwarleagues/wars/{warTag}` | 获取 CWL 单场战争 |
| `getCapitalRaidSeasons` | `GET /clans/{clanTag}/capitalraidseasons` | 获取都城突袭记录 |
| `getLocations` | `GET /locations` | 获取地区列表 |
| `getLocation` | `GET /locations/{locationId}` | 获取地区详情 |
| `getClanRankings` | `GET /locations/{locationId}/rankings/clans` | 部落排行榜 |
| `getPlayerRankings` | `GET /locations/{locationId}/rankings/players` | 玩家排行榜 |
| `getBuilderClanRankings` | `GET /locations/{locationId}/rankings/clans-builder-base` | 建筑大师部落排行榜 |
| `getBuilderPlayerRankings` | `GET /locations/{locationId}/rankings/players-builder-base` | 建筑大师玩家排行榜 |
| `getCapitalRankings` | `GET /locations/{locationId}/rankings/capitals` | 都城排行榜 |
| `getLeagues` | `GET /leagues` | 普通联赛列表 |
| `getLeague` | `GET /leagues/{leagueId}` | 普通联赛详情 |
| `getLeagueSeasons` | `GET /leagues/{leagueId}/seasons` | 联赛赛季列表 |
| `getLeagueSeasonRanking` | `GET /leagues/{leagueId}/seasons/{seasonId}` | 联赛赛季排名 |
| `getWarLeagues` | `GET /warleagues` | 战争联赛列表 |
| `getWarLeague` | `GET /warleagues/{leagueId}` | 战争联赛详情 |
| `getCapitalLeagues` | `GET /capitalleagues` | 都城联赛列表 |
| `getCapitalLeague` | `GET /capitalleagues/{leagueId}` | 都城联赛详情 |
| `getBuilderBaseLeagues` | `GET /builderbaseleagues` | 建筑大师联赛列表 |
| `getBuilderBaseLeague` | `GET /builderbaseleagues/{leagueId}` | 建筑大师联赛详情 |
| `getClanLabels` | `GET /labels/clans` | 部落标签列表 |
| `getPlayerLabels` | `GET /labels/players` | 玩家标签列表 |
| `getGoldPassSeason` | `GET /goldpass/seasons/current` | 当前黄金令牌赛季 |

---

# 9. 官方 API 不能做的事情

官方 API 主要是查询和验证，不能直接操作游戏内状态。

不能做：

- 修改玩家资料
- 修改部落设置
- 踢人、邀请人、任命职位
- 读取部落聊天
- 发送部落邮件
- 自动进攻或操作账号
- 查询腾讯国服数据
- 绕过玩家 API Token 验证

---

# 10. 项目优先接入建议

建议优先级：

1. `getCurrentWar`：当前部落战看板、漏打提醒。
2. `getLeagueGroup` + `getLeagueWar`：CWL 管理、报名、排阵、战绩统计。
3. `getWarLog`：历史战争统计。
4. `getCapitalRaidSeasons`：都城突袭统计。
5. `getMembers`：成员同步、捐兵统计、职位判断。
6. `searchClans`：部落发现与搜索。
7. `rankings`：排行榜功能。

---

# 11. 参考来源

- Clash of Clans Developer API 官方文档：`https://developer.clashofclans.com/`
- 当前项目代理建议：小程序 / CloudBase 云函数 -> 轻量服务器代理 -> Clash of Clans API
