// ==UserScript==
// @name         X.com 书签导出为 Markdown
// @namespace    http://tampermonkey.net/
// @version      2.1
// @description  将 X.com (Twitter) 的书签整理并导出为 Markdown 格式
// @author       You
// @match        https://x.com/i/bookmarks*
// @match        https://twitter.com/i/bookmarks*
// @match        https://www.x.com/i/bookmarks*
// @match        https://www.twitter.com/i/bookmarks*
// @grant        none
// @run-at       document-end
// ==/UserScript==

(function () {
  "use strict";

  // 等待页面加载完成
  function waitForElement(selector, timeout = 10000) {
    return new Promise((resolve, reject) => {
      const startTime = Date.now();
      const checkExist = setInterval(() => {
        const element = document.querySelector(selector);
        if (element) {
          clearInterval(checkExist);
          resolve(element);
        } else if (Date.now() - startTime > timeout) {
          clearInterval(checkExist);
          reject(new Error(`Element ${selector} not found`));
        }
      }, 100);
    });
  }

  // 创建导出按钮
  function createExportButton() {
    // 检查是否已经存在按钮
    const existingButton = document.getElementById("x-bookmark-export-btn");
    if (existingButton) {
      console.log("导出按钮已存在，跳过创建");
      return existingButton;
    }

    const button = document.createElement("button");
    button.id = "x-bookmark-export-btn";
    button.textContent = "📥 导出书签为 Markdown";
    button.style.cssText = `
            position: fixed;
            top: 80px;
            right: 20px;
            z-index: 99999;
            padding: 12px 20px;
            background: linear-gradient(135deg, #1DA1F2 0%, #0d8bd9 100%);
            color: white;
            border: none;
            border-radius: 25px;
            font-size: 14px;
            font-weight: bold;
            cursor: pointer;
            box-shadow: 0 4px 12px rgba(29, 161, 242, 0.4);
            transition: all 0.3s ease;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        `;

    let isExporting = false;

    button.onmouseover = () => {
      if (!isExporting) {
        button.style.transform = "translateY(-2px)";
        button.style.boxShadow = "0 6px 16px rgba(29, 161, 242, 0.6)";
      }
    };

    button.onmouseout = () => {
      if (!isExporting) {
        button.style.transform = "translateY(0)";
        button.style.boxShadow = "0 4px 12px rgba(29, 161, 242, 0.4)";
      }
    };

    button.onclick = async () => {
      if (isExporting) {
        alert("正在导出中，请稍候...");
        return;
      }

      isExporting = true;
      button.textContent = "⏳ 导出中...";
      button.style.cursor = "not-allowed";
      button.style.opacity = "0.7";

      try {
        await exportBookmarks();
      } finally {
        isExporting = false;
        button.textContent = "📥 导出书签为 Markdown";
        button.style.cursor = "pointer";
        button.style.opacity = "1";
      }
    };

    // 尝试添加到body
    try {
      document.body.appendChild(button);
      console.log("✅ 导出按钮已成功添加到页面");

      // 验证按钮是否真的添加成功
      setTimeout(() => {
        const addedButton = document.getElementById("x-bookmark-export-btn");
        if (addedButton) {
          console.log(
            "✅ 按钮验证成功，可见性:",
            addedButton.offsetWidth > 0 && addedButton.offsetHeight > 0,
          );
        } else {
          console.error("❌ 按钮添加后验证失败");
        }
      }, 100);
    } catch (error) {
      console.error("❌ 添加按钮到body失败:", error);

      // 尝试添加到其他可能的容器
      const containers = [
        document.documentElement,
        document.querySelector("#app"),
        document.querySelector('[role="main"]'),
        document.querySelector('div[style*="min-height: 100vh"]'),
      ];

      for (const container of containers) {
        if (container) {
          try {
            container.appendChild(button);
            console.log("✅ 按钮已添加到备用容器");
            break;
          } catch (e) {
            console.warn("备用容器添加失败:", e);
          }
        }
      }
    }

    return button;
  }

  // 创建进度提示
  function createProgressModal() {
    const modal = document.createElement("div");
    modal.id = "export-progress-modal";
    modal.style.cssText = `
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            z-index: 10000;
            background: white;
            padding: 30px;
            border-radius: 15px;
            box-shadow: 0 8px 32px rgba(0, 0, 0, 0.3);
            min-width: 300px;
            text-align: center;
            display: none;
        `;

    modal.innerHTML = `
            <h3 style="margin: 0 0 15px 0; color: #1DA1F2;">导出进度</h3>
            <div style="margin: 15px 0;">
                <div id="progress-text" style="font-size: 14px; color: #666; margin-bottom: 10px;">准备中...</div>
                <div style="background: #e1e8ed; border-radius: 10px; height: 20px; overflow: hidden;">
                    <div id="progress-bar" style="background: #1DA1F2; height: 100%; width: 0%; transition: width 0.3s;"></div>
                </div>
            </div>
        `;

    document.body.appendChild(modal);
    return modal;
  }

  // 更新进度
  function updateProgress(current, total, text) {
    const modal = document.getElementById("export-progress-modal");
    const progressText = document.getElementById("progress-text");
    const progressBar = document.getElementById("progress-bar");

    if (modal && progressText && progressBar) {
      modal.style.display = "block";
      progressText.textContent = text || `已收集 ${current} / ${total} 条书签`;
      progressBar.style.width = `${(current / total) * 100}%`;
    }
  }

  // 提取推文信息
  async function extractTweetInfo(article) {
    const tweetData = {
      author: "",
      username: "",
      content: "",
      link: "",
      timestamp: "",
      images: [],
      videos: [],
      hasVideo: false,
    };

    try {
      // 提取作者信息
      const authorElement = article.querySelector('[data-testid="User-Name"]');
      if (authorElement) {
        const nameSpan = authorElement.querySelector("span");
        if (nameSpan) {
          tweetData.author = nameSpan.textContent.trim();
        }
        const links = authorElement.querySelectorAll("a");
        for (let link of links) {
          const href = link.getAttribute("href");
          if (href && href.startsWith("/") && !href.includes("/status/")) {
            tweetData.username = href.substring(1);
            break;
          }
        }
      }

      // 提取推文内容
      const tweetTextElement = article.querySelector(
        '[data-testid="tweetText"]',
      );
      if (tweetTextElement) {
        tweetData.content = tweetTextElement.textContent.trim();
      }

      // 提取推文链接
      const timeElement = article.querySelector("time");
      if (timeElement) {
        const linkElement = timeElement.parentElement;
        if (linkElement && linkElement.tagName === "A") {
          const href = linkElement.getAttribute("href");
          if (href) {
            tweetData.link = href.startsWith("http")
              ? href
              : `https://x.com${href}`;
          }
        }
        tweetData.timestamp = timeElement.getAttribute("datetime") || "";
      }

      // 提取图片
      const images = article.querySelectorAll('[data-testid="tweetPhoto"] img');
      images.forEach((img) => {
        const src = img.getAttribute("src");
        if (src && !src.includes("profile_images")) {
          const originalSrc = src.replace(/&name=\w+/, "&name=orig");
          tweetData.images.push(originalSrc);
        }
      });

      // 检查并提取视频信息
      const videoElement = article.querySelector('[data-testid="videoPlayer"]');
      if (videoElement) {
        tweetData.hasVideo = true;

        // 提取视频源信息
        const videoSources = await extractVideoSources(article, tweetData.link);
        if (videoSources.length > 0) {
          tweetData.videos = videoSources;
        }

        // 如果没有找到视频源，至少保留推文链接
        if (tweetData.videos.length === 0 && tweetData.link) {
          tweetData.videos.push({
            type: "link",
            url: tweetData.link,
            title: "查看推文中的视频",
          });
        }
      }
    } catch (error) {
      console.error("Error extracting tweet info:", error);
    }

    return tweetData;
  }

  // 提取视频源信息（简化版本）
  async function extractVideoSources(article, tweetUrl) {
    const videoSources = [];

    try {
      // 从图片缩略图推断视频地址
      const thumbnailImages = article.querySelectorAll(
        'img[src*="amplify_video_thumb"], img[src*="tweet_video_thumb"]',
      );
      thumbnailImages.forEach((img) => {
        const src = img.getAttribute("src");
        if (src) {
          const videoUrls = constructVideoUrlFromThumbnail(src);
          if (videoUrls && videoUrls.length > 0) {
            videoUrls.forEach((videoUrl) => {
              if (!videoSources.find((v) => v.url === videoUrl)) {
                const isM3u8 = videoUrl.includes(".m3u8");
                videoSources.push({
                  type: isM3u8 ? "hls" : "video",
                  url: videoUrl,
                  format: isM3u8 ? "m3u8" : "mp4",
                  thumbnail: src,
                });
              }
            });
          }
        }
      });

      // 从 video 标签获取 src（排除 blob URL）
      const videoElements = article.querySelectorAll("video");
      videoElements.forEach((video) => {
        const src = video.getAttribute("src");
        if (
          src &&
          !src.startsWith("blob:") &&
          !videoSources.find((v) => v.url === src)
        ) {
          videoSources.push({
            type: "video",
            url: src.startsWith("http") ? src : `https://x.com${src}`,
            format: "video",
          });
        }

        // 检查 source 标签
        const sourceElements = video.querySelectorAll("source");
        sourceElements.forEach((source) => {
          const src = source.getAttribute("src");
          if (
            src &&
            !src.startsWith("blob:") &&
            !videoSources.find((v) => v.url === src)
          ) {
            videoSources.push({
              type: "video",
              url: src.startsWith("http") ? src : `https://x.com${src}`,
              format: source.getAttribute("type") || "video",
            });
          }
        });
      });
    } catch (error) {
      console.warn("提取视频源时出错:", error);
    }

    return videoSources;
  }

  // 从缩略图URL构造视频URL
  function constructVideoUrlFromThumbnail(thumbnailUrl) {
    try {
      const videoIdMatch =
        thumbnailUrl.match(/\/amplify_video_thumb\/(\d+)/) ||
        thumbnailUrl.match(/\/tweet_video_thumb\/(\d+)/);

      if (videoIdMatch) {
        const videoId = videoIdMatch[1];

        // 从缩略图URL中提取文件路径信息
        const pathParts = thumbnailUrl.split("/");
        const fileName = pathParts[pathParts.length - 1]?.split(".")[0];

        // 构造多个可能的视频URL格式
        const possibleUrls = [];

        // 基于实际Twitter视频URL格式
        if (fileName && fileName !== videoId) {
          // 使用缩略图文件名
          possibleUrls.push(
            `https://video.twimg.com/amplify_video/${videoId}/vid/${fileName}.mp4`,
            `https://video.twimg.com/amplify_video/${videoId}/pl/${fileName}.m3u8`,
          );
        }

        // 标准格式
        possibleUrls.push(
          `https://video.twimg.com/amplify_video/${videoId}/vid/720x1280/0.mp4`,
          `https://video.twimg.com/amplify_video/${videoId}/vid/1280x720/0.mp4`,
          `https://video.twimg.com/amplify_video/${videoId}/vid/640x360/0.mp4`,
          `https://video.twimg.com/amplify_video/${videoId}/pl/720p.m3u8`,
          `https://video.twimg.com/amplify_video/${videoId}/pl/480p.m3u8`,
        );

        // Ext video 格式
        possibleUrls.push(
          `https://video.twimg.com/ext_tw_video/${videoId}/pu/vid/1280x720/0.mp4`,
          `https://video.twimg.com/ext_tw_video/${videoId}/pu/vid/640x360/0.mp4`,
          `https://video.twimg.com/ext_tw_video/${videoId}/pu/pl/720p.m3u8`,
        );

        return possibleUrls;
      }
    } catch (error) {
      console.warn("构造视频URL失败:", error);
    }

    return [];
  }

  // 格式化日期
  function formatDate(dateString) {
    if (!dateString) return "";
    const date = new Date(dateString);
    return date.toLocaleString("zh-CN", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  // 转换为 Markdown
  function convertToMarkdown(tweets) {
    let markdown = `# X.com 书签导出\n\n`;
    markdown += `> 导出时间: ${new Date().toLocaleString("zh-CN")}\n`;
    markdown += `> 共 ${tweets.length} 条书签\n\n`;
    markdown += `---\n\n`;

    tweets.forEach((tweet, index) => {
      markdown += `## ${index + 1}. [@${tweet.username || "unknown"}](https://x.com/${tweet.username})\n\n`;

      if (tweet.author) {
        markdown += `**作者**: ${tweet.author}\n\n`;
      }

      if (tweet.timestamp) {
        markdown += `**时间**: ${formatDate(tweet.timestamp)}\n\n`;
      }

      if (tweet.link) {
        markdown += `**链接**: ${tweet.link}\n\n`;
      }

      if (tweet.content) {
        markdown += `**内容**:\n\n${tweet.content}\n\n`;
      }

      if (tweet.images.length > 0) {
        markdown += `**图片**:\n\n`;
        tweet.images.forEach((img, imgIndex) => {
          markdown += `![Image ${imgIndex + 1}](${img})\n\n`;
        });
      }

      if (tweet.videos.length > 0) {
        markdown += `**视频**:\n\n`;
        tweet.videos.forEach((video, videoIndex) => {
          if (typeof video === "object" && video.url) {
            markdown += `🎬 [视频 ${videoIndex + 1}](${video.url})\n\n`;
          } else if (typeof video === "string") {
            markdown += `🎬 [视频 ${videoIndex + 1}](${video})\n\n`;
          }
        });
      } else if (tweet.hasVideo) {
        markdown += `**📹 包含视频**（未能提取视频地址）\n\n`;
      }

      markdown += `---\n\n`;
    });

    return markdown;
  }

  // 下载文件
  function downloadMarkdown(content) {
    const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `x-bookmarks-${new Date().getTime()}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // 去重函数
  function removeDuplicates(tweets) {
    const seen = new Set();
    return tweets.filter((tweet) => {
      const key = tweet.link;
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
  }

  // 主导出函数
  async function exportBookmarks() {
    try {
      updateProgress(0, 100, "开始导出...");

      // 创建书签集合，使用Map来避免重复并保持顺序
      const bookmarkMap = new Map();
      let totalFound = 0;

      // 滚动加载并实时收集书签
      await scrollToLoadMoreAndCollect(bookmarkMap);

      // 转换为数组
      const tweets = Array.from(bookmarkMap.values());

      if (tweets.length === 0) {
        alert("未找到任何书签，请确保您在书签页面并且已登录！");
        document.getElementById("export-progress-modal").style.display = "none";
        return;
      }

      updateProgress(
        90,
        100,
        `正在生成 Markdown 文件... (共 ${tweets.length} 条唯一书签)`,
      );

      // 转换为 Markdown
      const markdown = convertToMarkdown(tweets);

      updateProgress(100, 100, "准备下载文件...");

      // 下载文件
      downloadMarkdown(markdown);

      // 显示成功消息
      setTimeout(() => {
        document.getElementById("export-progress-modal").style.display = "none";
        alert(
          `✅ 成功导出 ${tweets.length} 条书签！\n总发现: ${totalFound} 条\n最终导出: ${tweets.length} 条`,
        );
      }, 500);
    } catch (error) {
      console.error("Export error:", error);
      alert("导出失败: " + error.message + "\n请检查网络连接或刷新页面重试");
      document.getElementById("export-progress-modal").style.display = "none";
    }
  }

  // 滚动加载并实时收集书签
  async function scrollToLoadMoreAndCollect(bookmarkMap, maxScrolls = 50) {
    let previousHeight = 0;
    let unchangedCount = 0;
    let scrollCount = 0;
    let lastTweetCount = 0;
    let totalFound = 0;

    while (scrollCount < maxScrolls && unchangedCount < 3) {
      // 在滚动前先收集当前的书签
      const currentArticles = document.querySelectorAll(
        'article[data-testid="tweet"]',
      );
      const newlyFound = await collectBookmarksFromArticles(
        currentArticles,
        bookmarkMap,
      );

      if (newlyFound > 0) {
        totalFound += newlyFound;
        updateProgress(
          Math.min(scrollCount * 2, 85),
          100,
          `正在加载并收集书签... (已发现 ${bookmarkMap.size} 条)`,
        );
      }

      // 滚动到底部
      window.scrollTo(0, document.body.scrollHeight);
      await new Promise((resolve) => setTimeout(resolve, 1500));

      const currentHeight = document.body.scrollHeight;
      const articles = document.querySelectorAll(
        'article[data-testid="tweet"]',
      );
      const currentTweetCount = articles.length;

      // 检查是否有新内容加载
      if (
        currentHeight === previousHeight &&
        currentTweetCount === lastTweetCount
      ) {
        unchangedCount++;
      } else {
        unchangedCount = 0;
        previousHeight = currentHeight;
        lastTweetCount = currentTweetCount;
      }
      scrollCount++;
    }

    // 最后再收集一次确保没有遗漏
    const finalArticles = document.querySelectorAll(
      'article[data-testid="tweet"]',
    );
    await collectBookmarksFromArticles(finalArticles, bookmarkMap);

    console.log(
      `收集完成: 发现 ${totalFound} 个新书签，总共 ${bookmarkMap.size} 个唯一书签`,
    );
  }

  // 从文章元素中收集书签
  async function collectBookmarksFromArticles(articles, bookmarkMap) {
    let newlyFound = 0;

    for (const article of articles) {
      try {
        const tweetData = await extractTweetInfo(article);

        // 只添加有效且完整的书签
        if (tweetData.link && tweetData.username && tweetData.content) {
          // 使用链接作为唯一键
          if (!bookmarkMap.has(tweetData.link)) {
            bookmarkMap.set(tweetData.link, tweetData);
            newlyFound++;
          }
        }
      } catch (error) {
        console.warn("提取书签时出错:", error);
      }
    }

    return newlyFound;
  }

  // 初始化
  async function init() {
    console.log("开始初始化 X.com 书签导出脚本...");

    try {
      // 首先创建UI，不要等待页面元素
      createExportButton();
      createProgressModal();
      console.log("导出按钮和进度条已创建");

      // 等待一下确保页面稳定
      await new Promise((resolve) => setTimeout(resolve, 1000));

      // 检查页面是否为书签页面
      const isBookmarksPage = window.location.href.includes("/bookmarks");
      if (!isBookmarksPage) {
        console.warn("警告：当前页面不是书签页面，脚本可能无法正常工作");
        return;
      }

      // 尝试等待页面内容，但不要因为找不到就失败
      try {
        await waitForElement('article[data-testid="tweet"]', 5000);
        console.log("页面内容加载完成");
      } catch (e) {
        console.warn("页面内容检测超时，但脚本仍可使用：", e.message);
      }

      console.log("✅ X.com 书签导出脚本初始化成功！");
    } catch (error) {
      console.error("❌ 初始化脚本时出错:", error);

      // 即使出错也要尝试创建按钮
      try {
        createExportButton();
        console.log("在错误情况下仍创建了导出按钮");
      } catch (buttonError) {
        console.error("创建导出按钮失败:", buttonError);
      }
    }
  }

  // 手动触发按钮显示的调试函数
  window.showExportButton = function () {
    console.log("手动触发导出按钮显示");
    try {
      const button = createExportButton();
      console.log("手动创建按钮完成:", button);
      return button;
    } catch (error) {
      console.error("手动创建按钮失败:", error);
    }
  };

  // 检查按钮状态的调试函数
  window.checkButtonStatus = function () {
    const button = document.getElementById("x-bookmark-export-btn");
    console.log("按钮状态检查:");
    console.log("- 按钮是否存在:", !!button);
    if (button) {
      console.log(
        "- 按钮可见性:",
        button.offsetWidth > 0 && button.offsetHeight > 0,
      );
      console.log("- 按钮位置:", button.getBoundingClientRect());
      console.log("- 按钮样式:", button.style.cssText);
    }
    return button;
  };

  // 强制初始化函数
  window.forceInitScript = function () {
    console.log("强制初始化脚本...");
    try {
      createExportButton();
      createProgressModal();
      console.log("✅ 强制初始化成功");
      return true;
    } catch (error) {
      console.error("❌ 强制初始化失败:", error);
      return false;
    }
  };

  // 测试视频URL构造
  window.testVideoUrlConstruction = function (thumbnailUrl) {
    if (!thumbnailUrl) {
      // 自动查找缩略图
      const thumbnails = document.querySelectorAll(
        'img[src*="amplify_video_thumb"], img[src*="tweet_video_thumb"]',
      );
      if (thumbnails.length > 0) {
        thumbnailUrl = thumbnails[0].getAttribute("src");
        console.log("找到缩略图:", thumbnailUrl);
      } else {
        console.log("未找到视频缩略图");
        return;
      }
    }

    console.log("测试视频URL构造，缩略图URL:", thumbnailUrl);
    const videoUrls = constructVideoUrlFromThumbnail(thumbnailUrl);
    console.log("构造的视频URLs:", videoUrls);

    if (videoUrls && videoUrls.length > 0) {
      console.log("构造的视频URL列表:");
      videoUrls.forEach((url, index) => {
        console.log(`${index + 1}. ${url}`);
      });

      // 尝试测试第一个URL是否可访问
      const testUrl = videoUrls[0];
      console.log("测试第一个URL:", testUrl);

      // 创建测试链接
      const testLink = document.createElement("a");
      testLink.href = testUrl;
      testLink.target = "_blank";
      testLink.textContent = "测试视频URL";
      testLink.style.cssText =
        "position: fixed; top: 120px; right: 20px; z-index: 99999; background: red; color: white; padding: 10px; text-decoration: none;";
      document.body.appendChild(testLink);

      console.log("已创建测试链接，点击右上角红色链接测试视频URL");
    } else {
      console.log("未能构造任何视频URL");
    }

    return videoUrls;
  };

  // 多种方式确保初始化执行
  function tryInit() {
    console.log("尝试初始化脚本，页面状态:", document.readyState);
    console.log("当前URL:", window.location.href);
    console.log("脚本是否已加载:", typeof createExportButton === "function");

    try {
      init();
    } catch (error) {
      console.error("初始化时发生错误:", error);
      // 即使出错也尝试创建按钮
      setTimeout(() => {
        try {
          createExportButton();
          console.log("错误恢复后成功创建按钮");
        } catch (buttonError) {
          console.error("恢复时也无法创建按钮:", buttonError);
        }
      }, 1000);
    }
  }

  // 页面加载完成后初始化
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", tryInit);
  } else {
    tryInit();
  }

  // 额外的保险：页面完全加载后再试一次
  window.addEventListener("load", () => {
    setTimeout(tryInit, 2000);
  });

  // URL变化的检测（用于SPA）
  let lastUrl = location.href;
  new MutationObserver(() => {
    const url = location.href;
    if (url !== lastUrl && url.includes("/bookmarks")) {
      lastUrl = url;
      setTimeout(tryInit, 1000);
    }
  }).observe(document, { subtree: true, childList: true });
})();
