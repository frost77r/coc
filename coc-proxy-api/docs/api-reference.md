# COC API 代理文档

## 基础信息

- **Base URL**: `https://api.cochelper.com/v1`
- **认证方式**: `Authorization: Bearer <你的API Key>`
- **响应格式**: JSON
- **编码**: UTF-8

## 认证

所有 API 请求都需要在 Header 中携带 API Key：

```
Authorization: Bearer coc_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

或者在 URL 参数中传递：

```
GET https://api.cochelper.com/v1/player/%23ABC123?api_key=coc_xxx
```

## 响应格式

### 成功响应
```json
{
  "ok": true,
  "data": { ... },
  "meta": {
    "response_time_ms": 123
  }
}
```

### 错误响应
```json
{
  "ok": false,
  "error": "quota_exceeded",
  "message": "本月调用次数已用完 (1000/1000)"
}
```

## 限流

- 免费用户：50 次/天
- 基础版：1,000 次/月
- 专业版：5,000 次/月
- 企业版：30,000 次/月

响应头中包含限流信息：
- `X-RateLimit-Limit`: 总配额
- `X-RateLimit-Remaining`: 剩余次数

## API 端点

### 玩家信息

#### 获取玩家详情
```
GET /player/{tag}
```

**参数:**
| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| tag | string | 是 | 玩家标签（如 #ABC123） |

**示例:**
```bash
curl -H "Authorization: Bearer coc_xxx" \
  "https://api.cochelper.com/v1/player/%23ABC123"
```

**响应:**
```json
{
  "ok": true,
  "data": {
    "name": "PlayerName",
    "tag": "#ABC123",
    "townHallLevel": 15,
    "trophies": 5000,
    "bestTrophies": 5500,
    "warStars": 2000,
    "attackWins": 500,
    "defenseWins": 300,
    "heroes": [...],
    "troops": [...],
    "spells": [...]
  }
}
```

### 部落信息

#### 获取部落详情
```
GET /clan/{tag}
```

#### 获取部落成员
```
GET /clan/{tag}/members
```

#### 获取部落战争日志
```
GET /clan/{tag}/warlog
```

**参数:**
| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| limit | int | 否 | 返回数量，默认 10，最大 50 |
| after | string | 否 | 分页游标 |

### 排行榜

#### 部落排行榜
```
GET /rankings/clan
```

#### 玩家排行榜
```
GET /rankings/player
```

#### 建筑大师排行榜
```
GET /rankings/builder
```

#### 都城排行榜
```
GET /rankings/versus
```

**参数:**
| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| locationId | int | 否 | 地区 ID（默认全球 32000000） |
| limit | int | 否 | 返回数量，默认 20，最大 50 |
| after | string | 否 | 分页游标 |

### 联赛信息

#### 获取 CWL 联赛信息
```
GET /leagues/cwl
```

#### 获取 CWL 小组信息
```
GET /leagues/cwl/group
```

#### 获取 CWL 轮次信息
```
GET /leagues/cwl/round
```

**参数:**
| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| clanTag | string | 是 | 部落标签 |

### 其他

#### 获取地区列表
```
GET /locations
```

#### 获取部落标签
```
GET /labels/clan
```

#### 获取玩家标签
```
GET /labels/player
```

#### 获取金票赛季信息
```
GET /goldpass
```

## 错误码

| 错误码 | 说明 |
|--------|------|
| missing_api_key | 缺少 API Key |
| invalid_api_key | 无效的 API Key |
| quota_exceeded | 调用次数已用完 |
| rate_limit_exceeded | 请求过于频繁 |
| not_found | 资源不存在 |
| server_error | 服务器内部错误 |

## SDK 示例

### JavaScript
```javascript
const apiKey = 'coc_xxx';
const baseUrl = 'https://api.cochelper.com/v1';

async function getPlayer(tag) {
  const res = await fetch(`${baseUrl}/player/${encodeURIComponent(tag)}`, {
    headers: { 'Authorization': `Bearer ${apiKey}` }
  });
  return res.json();
}

// 使用
const player = await getPlayer('#ABC123');
console.log(player.data.name);
```

### Python
```python
import requests

API_KEY = 'coc_xxx'
BASE_URL = 'https://api.cochelper.com/v1'

def get_player(tag):
    headers = {'Authorization': f'Bearer {API_KEY}'}
    resp = requests.get(f'{BASE_URL}/player/{tag}', headers=headers)
    return resp.json()

# 使用
player = get_player('#ABC123')
print(player['data']['name'])
```

### cURL
```bash
curl -H "Authorization: Bearer coc_xxx" \
  "https://api.cochelper.com/v1/player/%23ABC123"
```
