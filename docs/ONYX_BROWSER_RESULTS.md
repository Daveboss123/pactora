# Onyx browser QA: completed order

**8 December 2026 — Gate 7 core flow verified.** The owner completed the [Adena browser walkthrough](ONYX_BROWSER_QA.md) against the local Pactora QA backend and the deployed `onyx-1` realm. Two organisations and two authorised wallets were used, but the same verified Pactora account operated both organisations. This run therefore proves the browser and chain workflow, **not** isolation between separate browser logins or hosted production readiness.

Pactora independently indexed and matched **all 14 order actions** to committed transactions and realm proof. The order reached **Completed**, revision 14, terms version 2, after the counterparty’s closure acceptance. The two closure actions used different wallets. No payment, custody or certification of physical goods was involved. This is separate from the [Gate 5 command-line acceptance](DEPLOYMENT.md#gate-5-deployed-onyx-acceptance).

| Action | Height | Confirmed transaction hash |
|---|---:|---|
| Share order | 1703738 | `dfdb1f199c3d8c3694d17584a8d2d2ebc08b15519555407be4e8e8f1bfa733af` |
| Accept order | 1703760 | `5f79987dec8905d6000a6e0e9e3d14bb83c944c7435ab2ad6c42ed336142ef7b` |
| Propose amendment | 1703790 | `88609aa0b7014e2742313869f9a8b82d52203acd2739e1216bc823aec8c1bb3c` |
| Accept amendment | 1703806 | `32b7f28e84811cd46834a7079bd3b7cf4164c46ff5e28e54c908b396e38ae7e9` |
| Record first delivery | 1703936 | `90391360f57042718865be4c936f7089c27aa373576bd9b7210aa2af79b45c18` |
| Acknowledge first delivery | 1703948 | `c5366511caaeba3ba2b1b8605c7fbe899888934655f336c34fceeb30a0cc45c9` |
| Raise issue | 1710672 | `34f0a272bd79fa8e61a757b1ecf008da64e805bccdc842f43fb880bbb11c6423` |
| Respond to issue | 1711494 | `ce6e1235614bc15682402487ab66a1bee69ba5a9e213c68df972281833e0955f` |
| Record second delivery | 1711693 | `3ce0e70a441fe72f647df86235afe696686ac6bb385290513d217be8c311f1a1` |
| Propose resolution | 1713291 | `8e3189d259c3b0af11eaaa7248c2ab34f07bbb79e5077cbb85d5d07d8bc97610` |
| Accept resolution | 1713457 | `7255dce806330cb9e7730ee742d542ad14e2b253f1782eb34f8b577f18e2a541` |
| Acknowledge second delivery | 1713493 | `6faf6e29d68d15d6a1ffff051483e22ab17940fb1abfd8ae8a583bd3934ab6f7` |
| Propose closure | 1713533 | `29994832a0515b84e1adc7ae6a30068df07332a8105e2bbb655b2fd26254f17b` |
| Accept closure | 1713543 | `a31c8383579aafe71fad124ef1979248551c4b13d5c936d9cbfc0ed814f8bd87` |

The issue request was reported before Pactora had indexed its block. It showed `UNKNOWN` while the worker was behind (including a QA restart), then confirmed from the original transaction at block 1710672 without re-signing it. The invoice, checks, file contents and account identity remained off-chain. This run did not test hosted mail delivery, a separate supplier account, hosted file access or external explorer links.
