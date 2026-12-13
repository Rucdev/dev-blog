---

title: "NW部署の業務がシステム化できたらいいなで作ってみる"
description: "AWXの代替を起点に、依頼の受付から承認・Ansibleでの投入・NetBoxへの反映までをまとめるNW部署向けフレームワーク nw-kanseitou を作った話"
pubDate: 2026-12-13T00:23:53+09:00
tags: ["Ansible", "Python", "Django", "NetBox"]

---

こちらは [エーピーコミュニケーションズ Advent Calendar 2026](https://qiita.com/advent-calendar/2026/ap-com) 4日目の記事です！
……のはずだったのですが、大遅刻です。すみません！！

## AWXのリリースが止まっている

私は業務でAWXを使ったNW自動化に取り組んでいます。

ですが、AWXは現在新規のリリースが止まっています。

正直言って昨今のセキュリティ周りのあれやこれやでかなり使い続けること自体がリスキーになってきていると感じています。

境界防御やEDRなど追加できるセキュリティでギリギリ保っているレベルというのが現状です。

まあ、Red Hat製品であるAnsible Automation Platformを購入せずAWXを使用している身なのでとやかくいう権利はないかなと。

じゃあどうするか、LLMもあるし自分で作ってみるか。

※ この記事内で触れないこと

- AWXとはなにか
- なぜAWXの開発が止まっていると感じているのか
- k8sとはなにか
- NetBoxとはなにか
- Djangoとはなにか
- Keycloakとはなにか

色々とぶっとばしていますがご了承ください。

## 何を作ったのか

インフラ部署の自動化をひとまとめにするフレームワーク、`nw-kanseitou`を作りました。

kanseitouは「管制塔」です。かつてあったAnsible Towerという製品名を思い出したりしてつけました。

最初はAWXの代替になるものをと思っていましたが、それだけなら[Semaphore UI](https://semaphoreui.com/docs/ja/)とかあるし今更かなと。

なので、依頼の受付から承認、Ansibleでの投入、NetBoxへの反映まで、インフラ自動化に関連するものをまるっと含めたものを作ってみようの精神です。

## 設計

実装はどうせLLMでやるので、ここは設計に力を入れてみようと思いました。

今回の場合で言えば、そもそもインフラ部署の業務って何なのかを見つめ直して要件をまとめることがまずもって必要になります。

こうした業務(領域)をドメインとして紐解いていく設計手法にドメイン駆動設計(DDD)というものがあります。

個人的にDDDが好きなのでなんちゃってDDDで進めました。

[超オススメスライド](https://speakerdeck.com/masuda220/aligning-software-architecture-and-business-strategy-2024-8-forkwill)

進め方はこんな順番です。

1. インフラ部署の業務を洗い出す
2. 業務どうしの関係を図にする
3. DDDの分類に当てはめて、どこを作り込むかを決める
4. 作り込まないところは既存のツールに任せる前提で、ツールを選ぶ

### ドメインを考える

私個人の主観なのですが、インフラ部署の業務は抽象的に表現すると「依頼」、「計画」、「管理」、「作業」の4つが主かなと考えています。

#### 依頼

他部署やお客様から、決まったサービスの規格に則った形で持ち込まれるものです。
ライフサイクルが短く、長くても1ヶ月以内には完了します。

#### 計画

OSのアップデートや機器の追加のように、自社の都合で進めるものです。
ライフサイクルが長く、年単位で動くものもあります。

#### 管理

機器やサービスの利用者の台帳管理や、監視によるサービスの提供状態の管理などです。
「サービス管理」と「機器管理」ではライフサイクルが違うなと思ったので、この2つに分けています。

#### 作業

「依頼」と「計画」には、それに付随する「作業」があります。
「作業」には、自動化できるものと手動でないとできないものがあります。

### 業務の関係と分類

これらをコネコネしたイメージとして、下記の図を描きました。
赤枠の「依頼」は、後で中核に分類する業務です。

```mermaid
graph
    o[依頼] --> sm
    j[計画] --> fm
    subgraph maintenance["管理"]
        sm[サービス管理] --> fm
        fm[機器管理]
    end
    o --> ao
    o --> ho
    j --> ao
    j --> ho
    subgraph work["作業"]
        ao[自動化作業]
        ho[手動作業]
   end
   style o fill:#FDECEC,stroke:#EE0000,stroke-width:4px
```

次に、どこを自分で作り込んで、どこを既存のツールに任せるかを決めたかったので、DDDの業務領域の分類（中核・補完・一般）に照らしてみました。
横軸は他社との差別化につながるか、縦軸は業務の複雑さです。こうなんじゃないかと。
点の色は、赤が自分たちでコードを書く業務（依頼の仕組み、Playbook、NetBoxのプラグイン）、灰色が既製品をそのまま使うか、システム化を見送る業務です。

```mermaid
---
config:
  themeVariables:
    quadrant1Fill: "#A8D5C2"
    quadrant2Fill: "#FBF3D9"
    quadrant3Fill: "#BFBFBF"
    quadrant4Fill: "#85B4D4"
    quadrant1TextFill: "#333333"
    quadrant2TextFill: "#333333"
    quadrant3TextFill: "#333333"
    quadrant4TextFill: "#333333"
    quadrantPointTextFill: "#333333"
---
quadrantChart
    title NW部署の業務の分類
    y-axis 複雑度小 --> 複雑度大
    x-axis 差別化小 --> 差別化大
    quadrant-1 中核
    quadrant-2 一般
    quadrant-3 一般または補完
    quadrant-4 補完
    依頼:::auto: [0.82, 0.85]
    自動化作業:::auto: [0.2, 0.7]
    サービス管理:::auto: [0.4, 0.6]
    機器管理:::manual: [0.28, 0.72]
    手動作業:::manual: [0.1, 0.4]
    計画:::manual: [0.4, 0.4] 
    classDef auto color: #EE0000, radius: 7
    classDef manual color: #4D4D4D, radius: 7
```

ということで、「依頼」を中核としてこの部分の自由度を最大化しながら、「機器管理」、「サービス管理」、「自動化作業」はツールを利用する方向にしました。

「計画」・「手動作業」については正直タスク管理ツール以上のものを作れる気がしなかったので今回は見送りにします。  

### ツールの選定

「機器管理」、「サービス管理」、「自動化作業」で使うツールについてですが、まず「自動化作業」はもともとがAWX代替を起点としているのでAnsibleを使用します。

そして「機器管理」は個人的な好みでNetBoxを使います。

「サービス管理」についてはNetBoxではプラグインを使ってカスタマイズしたアプリケーションを追加することができるためこれを利用します。

「依頼」を受ける側はDjangoにしました。  
NetBoxのプラグインがDjangoなので、同じ道具で揃えておきたいなって思いました。

あと、こういったサービスを複数立てるときどうしてもユーザー管理が分散してしまう苦しみがあるので認証周りはSSOでまとめておきたいです。

この辺あんまり詳しくないんですが、KeycloakというOSSが相性良さそうだと感じたのでこれを使用します。

これらを動かす基盤はKubernetesにしました。
Ansibleの実行を1回ずつJobとして切り出せて、機器に渡す変数や鍵もSecretで扱えるので、実行環境を分けたい今回の構成と相性が良さそうだったからです。

上げてきた要素をシステム視点で組み直すとこんな感じ。

```mermaid
flowchart TB
    subgraph control["自動化の管理面（Django）"]
        o[依頼]
    end
    subgraph ansible["Ansible実行環境"]
        ao[自動化作業]
    end
    subgraph netbox["NetBox"]
        sm["サービス管理<br>（カスタムプラグイン）"]
        fm[機器管理・保守]
    end
    Keycloak
    subgraph manual["システム化しない"]
        j[計画]
        ho[手動作業]
    end

    o --> sm
    o --連携--> ao
    sm --> fm
    control --認証--> Keycloak
    netbox --認証--> Keycloak
    j -.-> ho

    classDef keycloak fill:#E6F7FC,stroke:#00B8E3,stroke-width:2px,color:#4D4D4D
    classDef off fill:#F1F3F5,stroke:#ADB5BD,stroke-dasharray:4 3,color:#868E96
    class Keycloak keycloak
    class j,ho off

    style control fill:#F1F3F5,stroke:#868E96,stroke-width:2px,color:#212529
    style ansible fill:#FDECEC,stroke:#EE0000,stroke-width:2px,color:#1A1918
    style netbox fill:#E6FBF8,stroke:#00D9BE,stroke-width:2px,color:#001423
    style manual fill:transparent,stroke:#ADB5BD,stroke-dasharray:4 3,color:#868E96

    linkStyle 1 stroke:#EE0000,stroke-width:2px
    linkStyle 3,4 stroke:#00B8E3,stroke-width:2px
    linkStyle 5 stroke:#ADB5BD
```

## nw-kanseitouの概要

Djangoの`startproject`と同じノリで、`nw-kanseitou init`すると自分たち用のリポジトリの雛形ができます。あとはそこに自分たちの業務を書き足していきます。

```mermaid
flowchart LR
    people(["依頼者・担当者・承認者"])
    subgraph fw["nw-kanseitou（Django）"]
        ticket["作業票<br>起票・承認・監査ログ"]
        worker["ワーカー<br>投入・締めを流す"]
    end
    subgraph k8s["Ansible実行環境（k8sのJob）"]
        job["投入の Playbook"]
    end
    devices[("NW機器")]
    netbox[("NetBox")]
    Keycloak

    people --> ticket
    ticket --> worker
    worker --投入--> job
    job --> devices
    worker --締め--> netbox
    netbox -.写す.-> ticket
    fw --認証--> Keycloak
    netbox --認証--> Keycloak

    classDef keycloak fill:#E6F7FC,stroke:#00B8E3,stroke-width:2px,color:#4D4D4D
    class Keycloak keycloak
    style fw fill:#F1F3F5,stroke:#868E96,stroke-width:2px,color:#212529
    style k8s fill:#FDECEC,stroke:#EE0000,stroke-width:2px,color:#1A1918
    style netbox fill:#E6FBF8,stroke:#00D9BE,stroke-width:2px,color:#001423

    linkStyle 2,3 stroke:#EE0000,stroke-width:2px
    linkStyle 6,7 stroke:#00B8E3,stroke-width:2px
```

作業票からNetBoxへは、締めで結果を書き込みます。
逆向きの点線「写す」は、テナントやゾーン、機器といったNetBoxの台帳を、起票画面や割り当ての選択肢として作業票側に写してくる流れです。
台帳の正はNetBoxに置いたまま、依頼する側はそこにあるものから選ぶだけで済むようにしています。

### フレームワークと導入する側の分担

フレームワークが用意するのは次の5つだけで、それ以外の進め方は自由に書けることを意識しています。

1. 機器かNetBoxを変える業務は作業票に載る
2. 変更は、人が始めるか、決めた開始時刻が来るまで始まらない（既定は人が画面で始める）
3. 実行中のAnsibleが対象に含む機器には、他から触らない
4. すべての出来事は、追記専用の監査ログに残る
5. 締め中に入った作業票は、その作業票の締め（NetBoxへの書き込み）が終わるまで完了にならない

1件の作業票はこんな感じで進みます。

```mermaid
sequenceDiagram
    actor 依頼者
    actor 担当者
    actor 承認者
    participant fw as nw-kanseitou
    participant job as Ansible Job
    participant nb as NetBox

    依頼者->>fw: 起票（要件を書く）
    担当者->>fw: 割り当て（どの機器に入れるか）
    fw->>job: 情報収集（入れ先の候補出しなど）
    担当者->>fw: 承認依頼
    承認者->>fw: 承認
    担当者->>fw: 投入する（予約なら開始時刻に機械が始める）
    fw->>job: 投入（apply.yml）
    job-->>fw: 投入の結果
    fw->>nb: 締め（NetBoxに書く）
    Note over fw: 完了・監査ログに残る
```

確認中や承認待ちみたいな段階、誰が承認できるかは現場ごとに違うので、nw-kanseitouを導入する側（つまり自分たち）がルールとして書きます。
投入中と締め中は機械が動く区間なので、ここだけはフレームワークが固定で持っています。

投入をいつ始めるかも導入する側で決められます。
最初は開始時刻が来たら機械が流す形しかなかったんですが、現場だと担当者が立ち会って、準備ができたら自分で流すことのほうが多いんですよね。
なので今は、承認の後に担当者が画面の「投入する」ボタンを押して始めるのを既定にしています。
夜間作業みたいに時刻を決めておきたいときだけ、開始時刻を入れて予約にします。
承認が開始時刻より後になった予約は、承認した時点で投入が始まります。

承認者はこの割り当てを見てOKを出しているので、承認後は開始時刻も含めて割り当てはいじれません。変えたくなったら承認を取り下げて、もう一度承認をもらいます。

### リポジトリの形

ディレクトリ構成はフレームワーク側でがっちり決めていて、導入する側が自由に付けられるのはサービスと挙動の名前くらいです。
今回のDNSレコードの追加と削除だと、こんな感じになります。

```
/
├── pyproject.toml                 # パッケージ管理
├── rules/                         # ビジネスルール
│   ├── __init__.py                # rules = Rules(...)（既定の流れ・メンバー・触ってよい範囲・通知）
│   └── flows.py                   # 流れ（段階・人の操作・誰が承認できるか）
├── catalog/                       # サービスカタログ
│   ├── __init__.py
│   └── dns_record/                # サービス: 例 ‐> マネージドDNSサービス
│       ├── __init__.py            # Service と Action
│       ├── shapes.py              # モデルの形（NetBoxのどこにあるか、何で一意か）
│       ├── netbox/                # このサービスの NetBox プラグイン（DnsZone・DnsRecord）
│       │   ├── models.py
│       │   ├── filtersets.py
│       │   ├── api/
│       │   └── migrations/
│       └── actions/               # 挙動（依頼の種類）。中は挙動のディレクトリだけ
│           ├── __init__.py
│           ├── add/               # 挙動: 追加
│           │   ├── behavior.py    # 要件・割り当て・結果の型と締め
│           │   └── apply.yml      # 投入の Playbook（dnsmasq に書く）
│           └── delete/            # 挙動: 削除
│               ├── behavior.py
│               └── apply.yml
├── ee/requirements.yml            # Ansible 実行環境に足すコレクション
├── keycloak/realm.yaml            # 同梱の Keycloak に足すユーザーなど
└── deploy/
    ├── base/                      # nw-kanseitou が生成する。手で直さない
    └── production/                # 環境ごとの差分。自分で書く
```

`rules/`には全体に効くビジネスルール、`catalog/`には自分たちが提供しているサービスを置きます。
新しいサービスを始めるときは`catalog/`の下にディレクトリを掘って、型やPlaybook、NetBoxのモデルをそこにまとめて入れます。
0.5まではサービスの中身が`rules/`の下と根っこの`netbox/`に分かれていたので、サービス単位でまとまるように寄せました。

挙動は`rules/`に書いた既定の流れを通るので、挙動を足すだけならルールは基本触りません。既定と違う流れにしたい挙動だけ、例外として書きます。

ただし機器を対象にする挙動だけは、どの機器に触っていいかを`rules/`に一行足します。

Playbookの場所も宣言には書きません。
`catalog/<サービス>/actions/<挙動>/apply.yml`に置けば投入用、`reads/<名前>.yml`に置けば情報収集用のPlaybookとして勝手に拾われます。
情報収集用のPlaybookは機器やNetBoxを見るだけで何も変えないもので、担当者が作業票の画面から流して、入れ先の候補出しや事前の調査に使います。

後で出てくる起票画面の入力欄は、フレームワークが`behavior.py`の要件の型から作っています。
NetBoxでDNSレコードを管理する部分は`catalog/dns_record/netbox/`に置いたプラグインです。プラグインの名前（`catalog_dns_record`）や`PluginConfig`はフレームワークが決めるので、自分で書くのはモデルとREST APIの口くらいで済みます。

イメージは`nw-kanseitou build`で作るので、Containerfileも書かなくていいです。

```mermaid
flowchart LR
    subgraph repo["自分たちのリポジトリ"]
        rules["rules/"]
        catalog["catalog/<br>（サービスごとのNetBoxプラグインも）"]
        ee["ee/requirements.yml"]
        deploy["deploy/production/"]
    end
    build[["nw-kanseitou build"]]
    subgraph images["イメージ"]
        fwi["framework"]
        nbi["netbox"]
        eei["ee（Ansible実行環境）"]
    end
    cluster[("Kubernetes")]

    rules --> build
    catalog --> build
    ee --> build
    build --> fwi
    build --> nbi
    build --> eei
    images --> cluster
    deploy --kustomize--> cluster

    style repo fill:#F1F3F5,stroke:#868E96,stroke-width:2px,color:#212529
    style images fill:#FDECEC,stroke:#EE0000,stroke-width:2px,color:#1A1918
```

あとは`nw-kanseitou check`を手元やCIで流しておけば、辿り着けない段階がある流れやPlaybookの置き忘れにデプロイ前に気づけます。

## 使ってみよう

LLMのおかげで作ったフレームワークをPyPIに公開できたので、uvがあれば`uvx nw-kanseitou init`から始めることができます。

```sh
uvx nw-kanseitou init my-nw --images registry.example.com/my-nw --netbox --keycloak --postgres
cd my-nw
uv sync
uv run nw-kanseitou check
```

`--netbox`・`--keycloak`・`--postgres`はnw-kanseitouに同梱して動かすかどうかで、社内の認証基盤につなぐなら`--no-keycloak`のように外せます。

## 実装例

dnsmasqサーバーへのDNSレコードの追加・削除という簡単な依頼業務を実装してみました。（LLMにぶん投げ）

### 依頼の実装

まずは依頼を受け付ける起票画面です。
サービスと挙動を選んで要件を書くだけで、どの機器に入れるかといった割り当ては起票の後で担当者が決める形にしています。

![起票画面](./images/20261206080901.png)

依頼する側が書くのはテナントやゾーン、レコードの名前と値といった「何をしてほしいか」だけで、NW機器のことは知らなくてもいいようにしています。
また、purposeのように「顧客の情報」と印をつけた項目は、完了した作業票では消えるようになっています。

起票したものは作業票として一覧で見られます。

![作業票の一覧](./images/20261206080902.png)

作業票は確認中 → 承認待ち → 実行待ち → 投入中 → 締め中 → 完了と段階を進んでいきます。
一覧に出ているのは進行中の#2と#3で、完了した#1は後で詳細画面を見ます。

### NetBoxの登録状況

「管理」はNetBox側に寄せています。
DNSレコードは`catalog/dns_record/netbox/`に置いたプラグインでNetBoxに載せて、テナントに紐づけて見られるようにしました。

![NetBoxのDNSレコード](./images/20261206080903.png)

<details class="orca-details">
<summary>DNSレコードのNetBoxプラグインのモデル</summary>

```python title="catalog/dns_record/netbox/models.py"
class DnsZone(NetBoxModel):
    """権威ゾーン。自然なキーは名前。"""
    name = models.CharField(max_length=253, unique=True)
    description = models.CharField(max_length=200, blank=True)
    owner_tenant = models.ForeignKey(
        "tenancy.Tenant", on_delete=models.PROTECT, related_name="dns_zones",
        null=True, blank=True,
    )


class DnsRecord(NetBoxModel):
    """dnsmasq が配るべきレコード 1 件と、その依頼者。"""
    zone = models.ForeignKey(DnsZone, on_delete=models.PROTECT, related_name="records")
    name = models.CharField(max_length=63, help_text="ゾーン内の相対名。apex は @")
    fqdn = models.CharField(max_length=253)
    record_type = models.CharField(max_length=10, choices=RecordType.choices)
    value = models.CharField(max_length=512)
    ttl = models.PositiveIntegerField(default=300)

    # --- ここが「どのテナントが依頼者か」の管理 ---
    tenant = models.ForeignKey(
        "tenancy.Tenant", on_delete=models.PROTECT, related_name="dns_records",
        help_text="このレコードの依頼者テナント",
    )
    requested_by = models.CharField(max_length=150, blank=True, help_text="依頼した人 (表示名)")
    order_ref = models.CharField(max_length=64, blank=True, help_text="nw-kanseitou の作業票 ID。締めが書く")
    comment = models.CharField(max_length=200, blank=True)

    class Meta:
        ordering = ("zone", "fqdn", "record_type")
        constraints = (
            models.UniqueConstraint(
                fields=("zone", "fqdn", "record_type", "value"),
                name="unique_zone_fqdn_type_value",
            ),
        )

    def save(self, *args, **kwargs):
        # fqdn は name + zone から決まる。手入力のズレを防ぐため保存時に組み立てる
        self.fqdn = self.zone.name if self.name in ("@", "") else f"{self.name}.{self.zone.name}"
        super().save(*args, **kwargs)
```

</details>

投入先のdnsmasqもNetBoxにデバイスとして登録しているので、ファシリティ情報と同じところで管理できます。

![NetBoxのデバイス](./images/20261206080904.png)

### Ansibleの実行記録

最後に、完了した#1の詳細です。  
#1 は開始時刻を決めた予約の例で、aliceが起票してcarolが承認しました。承認したのが開始時刻（10:00）より後だったので、承認と同時に機械が投入を始めています。

![作業票の詳細](./images/20261206080905.png)

左上が依頼者の書いた要件、その隣が担当者の決めた割り当てで、下にAnsibleの実行結果がそのまま残ります。
Playbookは書き換えた設定を一時ファイルのまま`dnsmasq --test`にかけ、通ったときだけ置き換えてdnsmasqを再起動するようにして、壊れた設定で本番を止めないようにしています。

<details class="orca-details">
<summary>DNSレコードを追加するPlaybook</summary>

レコード行は「種別・FQDN・値」で1行を特定するので、NetBoxのモデルと同じく、同じ名前のAとAAAAや、値の違うTXTを何件でも並べられます。

dnsmasqの`mx-host`は「MXの名前、メール交換先、優先度」の順で指定します。この例では優先度を`10`に固定しています。`mx-host`にはレコードごとのTTLを指定できないため、他のレコードとは別に扱います。

dnsmasqはSIGHUPでは`/etc/hosts`などを読み直すだけで、`conf-dir`の設定は読み直しません。なので、反映はリロードではなく再起動にしています。dnsmasqはコンテナで動かしているので、`killall`で止めてコンテナごと立ち上がり直させます。

```yaml title="catalog/dns_record/actions/add/apply.yml"
- name: DNSレコードを追加する
  hosts: all
  gather_facts: false
  vars:
    conf: "/etc/dnsmasq.d/kanseitou-{{ requirement.zone }}.conf"
    fqdn: "{{ allocation.fqdn | regex_escape }}"
    value: "{{ requirement.value | regex_escape }}"
    # 種別・FQDN・値で1行を特定する (NetBox の一意制約と同じ粒度)
    record_key: >-
      {%- if requirement.record_type in ['A', 'AAAA'] -%}
      ^host-record={{ fqdn }},{{ value }},
      {%- elif requirement.record_type == 'CNAME' -%}
      ^cname={{ fqdn }},{{ value }}(\s|$)
      {%- elif requirement.record_type == 'TXT' -%}
      ^txt-record={{ fqdn }},"{{ value }}"
      {%- elif requirement.record_type == 'MX' -%}
      ^mx-host={{ fqdn }},{{ value }},
      {%- endif %}
  tasks:
    - name: ゾーンの管理ファイルを用意する
      ansible.builtin.lineinfile:
        path: "{{ conf }}"
        line: "# zone: {{ requirement.zone }} (managed by nw-kanseitou, do not edit by hand)"
        create: true
        mode: "0644"

    - name: レコード行を入れる (一時ファイルで構文チェックしてから置き換える)
      ansible.builtin.lineinfile:
        path: "{{ conf }}"
        regexp: "{{ record_key }}"
        line: >-
          {% if requirement.record_type in ['A', 'AAAA'] -%}
          host-record={{ allocation.fqdn }},{{ requirement.value }},{{ allocation.ttl }}
          {%- elif requirement.record_type == 'CNAME' -%}
          cname={{ allocation.fqdn }},{{ requirement.value }}
          {%- elif requirement.record_type == 'TXT' -%}
          txt-record={{ allocation.fqdn }},"{{ requirement.value }}"
          {%- elif requirement.record_type == 'MX' -%}
          mx-host={{ allocation.fqdn }},{{ requirement.value }},10
          {%- endif %} # tenant={{ requirement.tenant }}
        validate: dnsmasq --test --conf-file=%s
      notify: dnsmasq を再起動する

  handlers:
    - name: dnsmasq を再起動する
      # SIGHUP では conf-dir を読み直さない。止めてコンテナの再起動で立ち上がり直させる
      ansible.builtin.command: killall dnsmasq
      changed_when: true
```

</details>

<details class="orca-details">
<summary>DNSレコードを削除するPlaybook</summary>

追加と同じ「種別・FQDN・値」で行を特定して消します。同じ名前の別のレコードは残ります。

```yaml title="catalog/dns_record/actions/delete/apply.yml"
- name: DNSレコードを削除する
  hosts: all
  gather_facts: false
  vars:
    conf: "/etc/dnsmasq.d/kanseitou-{{ requirement.zone }}.conf"
    fqdn: "{{ allocation.fqdn | regex_escape }}"
    value: "{{ requirement.value | regex_escape }}"
    record_key: >-
      {%- if requirement.record_type in ['A', 'AAAA'] -%}
      ^host-record={{ fqdn }},{{ value }},
      {%- elif requirement.record_type == 'CNAME' -%}
      ^cname={{ fqdn }},{{ value }}(\s|$)
      {%- elif requirement.record_type == 'TXT' -%}
      ^txt-record={{ fqdn }},"{{ value }}"
      {%- elif requirement.record_type == 'MX' -%}
      ^mx-host={{ fqdn }},{{ value }},
      {%- endif %}
  tasks:
    - name: レコード行を消す (一時ファイルで構文チェックしてから置き換える)
      ansible.builtin.lineinfile:
        path: "{{ conf }}"
        regexp: "{{ record_key }}"
        state: absent
        validate: dnsmasq --test --conf-file=%s
      notify: dnsmasq を再起動する

  handlers:
    - name: dnsmasq を再起動する
      # SIGHUP では conf-dir を読み直さない。止めてコンテナの再起動で立ち上がり直させる
      ansible.builtin.command: killall dnsmasq
      changed_when: true
```

</details>

右側の監査ログには誰がいつ承認したか、機械がいつ投入したかが並ぶので、依頼の中身から承認、実際の投入結果までを一つの画面で追えるようになっています。
監査ログは各行をハッシュ値のチェーンでつないでいて、`nw-kanseitou verify_audit`で書き換えや消去を見つけられます。

こんな感じで、機器の管理やサービスの管理、機器の設定作業などをまるっとまとめたものができました。

## おわりに

こういう発想自体は前からあったんですが、なかなか手を動かすところまで行っていませんでした。

今回は設計に集中して、実装はほぼ全てClaude Codeに任せました。ありがとうClaude Code。
そのおかげでいい線までもっていくことができ、さらに自分が何をしたいかがはっきりしてきたような気がします。

アイデアはいちど形にしてみると面白いのでみなさんもぜひやりましょう。