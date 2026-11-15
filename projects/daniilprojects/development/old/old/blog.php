<?php
$token = getenv('NOTION_TOKEN') ?: 'ВАШ_NOTION_ТОКЕН';
$pageId = '34bb2f666a9680a1864eefad09b6a259';

$ch = curl_init("https://api.notion.com/v1/blocks/$pageId/children");
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_HTTPHEADER, [
    "Authorization: Bearer $token",
    "Notion-Version: 2022-06-28"
]);

$response = curl_exec($ch);
curl_close($ch);

$data = json_decode($response, true);

foreach ($data['results'] as $block) {
    if (isset($block['paragraph']['rich_text'][0]['plain_text'])) {
        echo "<p>" . $block['paragraph']['rich_text'][0]['plain_text'] . "</p>";
    }
}
?>