// ==UserScript==
// @name         X.com 书签导出为 Markdown
// @namespace    http://tampermonkey.net/
// @version      2.0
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
    button.id = "x-bookmark-export-btn"; // 添加ID用于检测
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

    // 尝试添加到body，如果失败则尝试其他容器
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
        document.querySelector("body"),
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
          // 获取原图链接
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

  // 提取视频源信息（包括 m3u8 地址）
  async function extractVideoSources(article, tweetUrl) {
    const videoSources = [];

    try {
      // 1. 从图片缩略图推断视频地址 - 新增方法
      const thumbnailImages = article.querySelectorAll(
        'img[src*="amplify_video_thumb"], img[src*="tweet_video_thumb"]',
      );
      thumbnailImages.forEach((img) => {
        const src = img.getAttribute("src");
        if (src) {
          // 从缩略图URL构造视频URL
          const videoUrl = constructVideoUrlFromThumbnail(src);
          if (videoUrl && !videoSources.find((v) => v.url === videoUrl)) {
            videoSources.push({
              type: "hls",
              url: videoUrl,
              format: "m3u8",
              thumbnail: src,
            });
          }
        }
      });

      // 2. 从 video 标签获取 src（排除 blob URL）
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

      // 3. 从整个页面的脚本中深度搜索视频信息 - 改进方法
      const allScripts = document.querySelectorAll("script");
      allScripts.forEach((script) => {
        const content = script.textContent;

        // 查找各种视频URL格式
        const videoPatterns = [
          /https?:\/\/video\.twimg\.com\/[^"'\s]+\/(?:playlist|stream|pl)\.m3u8[^"'\s]*/g,
          /https?:\/\/pbs\.twimg\.com\/[^"'\s]+\/(?:playlist|stream|pl)\.m3u8[^"'\s]*/g,
          /https?:\/\/[^"'\s]*\.m3u8[^"'\s]*/g,
          /https?:\/\/video\.twimg\.com\/[^"'\s]*\.mp4[^"'\s]*/g,
          /https?:\/\/[^"'\s]*\.mp4[^"'\s]*/g,
          /"video_url":\s*"([^"]+)"/g,
          /"playbackUrl":\s*"([^"]+)"/g,
          /"variant_url":\s*"([^"]+)"/g,
          /"mediaUrl":\s*"([^"]+)"/g,
        ];

        videoPatterns.forEach((pattern) => {
          const matches = content.match(pattern);
          if (matches) {
            matches.forEach((match) => {
              // 清理匹配的URL
              let url = match;
              if (url.includes(":")) {
                url = url.split(":").pop().replace(/["']/g, "");
              }

              if (
                url &&
                url.startsWith("http") &&
                !url.includes("profile_images") &&
                !videoSources.find((v) => v.url === url)
              ) {
                const format = url.includes(".m3u8")
                  ? "m3u8"
                  : url.includes(".mp4")
                    ? "mp4"
                    : "video";
                videoSources.push({
                  type: format === "m3u8" ? "hls" : "video",
                  url: url,
                  format: format,
                });
              }
            });
          }
        });
      });

      // 3. 尝试从 data 属性中提取
      const videoElementsWithData = article.querySelectorAll(
        "[data-video-url], [data-src], [data-url]",
      );
      videoElementsWithData.forEach((element) => {
        ["data-video-url", "data-src", "data-url"].forEach((attr) => {
          const url = element.getAttribute(attr);
          if (
            url &&
            (url.includes(".m3u8") || url.includes(".mp4")) &&
            !videoSources.find((v) => v.url === url)
          ) {
            videoSources.push({
              type: url.includes(".m3u8") ? "hls" : "video",
              url: url.startsWith("http") ? url : `https://x.com${url}`,
              format: url.includes(".m3u8") ? "m3u8" : "mp4",
            });
          }
        });
      });

      // 4. 尝试从推文ID构造视频URL - 改进方法
      if (videoSources.length === 0 && tweetUrl) {
        const tweetId = tweetUrl.match(/status\/(\d+)/)?.[1];
        if (tweetId) {
          // 尝试多种可能的视频URL格式
          const possibleVideoUrls = [
            // Twitter/X Video CDN 格式
            `https://video.twimg.com/ext_tw_video/${tweetId}/pu/vid/1280x720/0.mp4`,
            `https://video.twimg.com/ext_tw_video/${tweetId}/pu/vid/640x360/0.mp4`,
            `https://video.twimg.com/ext_tw_video/${tweetId}/pu/vid/320x180/0.mp4`,
            `https://video.twimg.com/ext_tw_video/${tweetId}/pu/pl/720p.m3u8`,
            `https://video.twimg.com/ext_tw_video/${tweetId}/pu/pl/480p.m3u8`,
            `https://video.twimg.com/ext_tw_video/${tweetId}/pu/pl/360p.m3u8`,
            // Amplify video 格式
            `https://video.twimg.com/amplify_video/${tweetId}/vid/1280x720/0.mp4`,
            `https://video.twimg.com/amplify_video/${tweetId}/vid/720x1280/0.mp4`,
            `https://video.twimg.com/amplify_video/${tweetId}/pl/720p.m3u8`,
            // 备用格式
            `https://pbs.twimg.com/tweet_video_thumb/${tweetId}/pu/img/0.jpg`, // 作为最后备用的缩略图
          ];

          // 只添加前几个最可能的视频URL，避免太多无效链接
          possibleVideoUrls.slice(0, 8).forEach((url) => {
            if (
              !url.includes(".jpg") &&
              !videoSources.find((v) => v.url === url)
            ) {
              videoSources.push({
                type: url.includes(".m3u8") ? "hls" : "video",
                url: url,
                format: url.includes(".m3u8") ? "m3u8" : "mp4",
                inferred: true,
                tweetId: tweetId,
              });
            }
          });
        }
      }
    } catch (error) {
      console.warn("提取视频源时出错:", error);
    }

    return videoSources;
  }

  // 从缩略图URL构造视频URL - 新增辅助函数
  function constructVideoUrlFromThumbnail(thumbnailUrl) {
    try {
      // 从缩略图URL中提取关键信息
      const videoIdMatch =
        thumbnailUrl.match(/\/amplify_video_thumb\/(\d+)/) ||
        thumbnailUrl.match(/\/tweet_video_thumb\/(\d+)/);

      if (videoIdMatch) {
        const videoId = videoIdMatch[1];
        // 构造可能的视频 URL
        const possibleUrls = [
          `https://video.twimg.com/amplify_video/${videoId}/vid/720x1280/mJzq_P2fKJT99aXG.mp4`,
          `https://video.twimg.com/amplify_video/${videoId}/vid/1280x720/mJzq_P2fKJT99aXG.mp4`,
          `https://video.twimg.com/amplify_video/${videoId}/pl/720p.m3u8`,
          `https://video.twimg.com/ext_tw_video/${videoId}/pu/vid/1280x720/0.mp4`,
          `https://video.twimg.com/ext_tw_video/${videoId}/pu/pl/720p.m3u8`,
        ];
        return possibleUrls[0]; // 返回第一个可能的URL
      }

      // 另一种模式 - 从文件名推断
      const pathParts = thumbnailUrl.split("/");
      const fileName = pathParts[pathParts.length - 1]?.split(".")[0];

      if (fileName && fileName.match(/^\d+$/)) {
        return `https://video.twimg.com/ext_tw_video/${fileName}/pu/pl/720p.m3u8`;
      }
    } catch (error) {
      console.warn("构造视频URL失败:", error);
    }

    return null;
  }

  // 滚动加载更多书签
  async function scrollToLoadMore(maxScrolls = 50) {
    let previousHeight = 0;
    let unchangedCount = 0;
    let scrollCount = 0;
    let lastTweetCount = 0;

    while (scrollCount < maxScrolls && unchangedCount < 3) {
      window.scrollTo(0, document.body.scrollHeight);
      await new Promise((resolve) => setTimeout(resolve, 1500));

      const currentHeight = document.body.scrollHeight;
      const tweets = document.querySelectorAll('article[data-testid="tweet"]');
      const currentTweetCount = tweets.length;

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

      // 更新进度 - 修正进度计算逻辑
      updateProgress(
        Math.min(scrollCount * 2, 95), // 让滚动进度最多到95%
        100,
        `正在加载更多书签... (已发现 ${currentTweetCount} 条)`,
      );
    }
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
            // 如果是视频对象，使用 video 标签
            if (video.type === "hls" || video.format === "m3u8") {
              markdown += `🎬 视频 ${videoIndex + 1} (HLS):\n\n`;
              markdown += `<video controls width="400" style="max-width: 100%;">\n`;
              markdown += `  <source src="${video.url}" type="application/x-mpegURL">\n`;
              markdown += `  <p>您的浏览器不支持 HLS 视频。请<a href="${video.url}">点击下载</a>或使用支持 HLS 的播放器。</p>\n`;
              markdown += `</video>\n\n`;
            } else if (video.format === "mp4") {
              markdown += `🎬 视频 ${videoIndex + 1} (MP4):\n\n`;
              markdown += `<video controls width="400" style="max-width: 100%;">\n`;
              markdown += `  <source src="${video.url}" type="video/mp4">\n`;
              markdown += `  <p>您的浏览器不支持视频标签。请<a href="${video.url}">点击下载</a>视频。</p>\n`;
              markdown += `</video>\n\n`;
            } else {
              markdown += `🎬 视频 ${videoIndex + 1}:\n\n`;
              markdown += `<video controls width="400" style="max-width: 100%;">\n`;
              markdown += `  <source src="${video.url}">\n`;
              markdown += `  <p>您的浏览器不支持视频。请<a href="${video.url}">点击播放</a>。</p>\n`;
              markdown += `</video>\n\n`;
            }
          } else if (typeof video === "string") {
            // 兼容旧版本，直接是URL字符串
            if (video.includes(".m3u8")) {
              markdown += `🎬 视频 ${videoIndex + 1} (HLS):\n\n`;
              markdown += `<video controls width="400" style="max-width: 100%;">\n`;
              markdown += `  <source src="${video}" type="application/x-mpegURL">\n`;
              markdown += `  <p>您的浏览器不支持 HLS 视频。请<a href="${video}">点击播放</a>。</p>\n`;
              markdown += `</video>\n\n`;
            } else {
              markdown += `🎬 视频 ${videoIndex + 1}:\n\n`;
              markdown += `<video controls width="400" style="max-width: 100%;">\n`;
              markdown += `  <source src="${video}">\n`;
              markdown += `  <p>您的浏览器不支持视频。请<a href="${video}">点击播放</a>。</p>\n`;
              markdown += `</video>\n\n`;
            }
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
          Math.min(scrollCount * 2, 85), // 滚动进度最多到85%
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

  // 调试视频提取功能
  window.testVideoExtraction = async function () {
    console.log("开始测试视频提取功能...");
    const articles = document.querySelectorAll('article[data-testid="tweet"]');
    console.log(`找到 ${articles.length} 个推文`);

    for (let i = 0; i < Math.min(articles.length, 5); i++) {
      const article = articles[i];
      try {
        const tweetData = await extractTweetInfo(article);
        if (tweetData.hasVideo || tweetData.videos.length > 0) {
          console.log(`发现视频推文 ${i + 1}:`, {
            author: tweetData.author,
            username: tweetData.username,
            link: tweetData.link,
            hasVideo: tweetData.hasVideo,
            videos: tweetData.videos,
          });
        }
      } catch (error) {
        console.warn(`测试推文 ${i + 1} 时出错:`, error);
      }
    }
  };

  // 深度调试视频URL构造
  window.debugVideoUrlConstruction = function () {
    console.log("开始深度调试视频URL构造...");

    // 查找所有可能包含视频的元素
    const videoElements = document.querySelectorAll(
      '[data-testid="videoPlayer"]',
    );
    const thumbnailImages = document.querySelectorAll(
      'img[src*="video_thumb"], img[src*="amplify_video"]',
    );

    console.log("视频播放器元素:", videoElements.length);
    console.log("视频缩略图元素:", thumbnailImages.length);

    // 检查缩略图URL
    thumbnailImages.forEach((img, index) => {
      const src = img.getAttribute("src");
      console.log(`缩略图 ${index + 1}:`, src);

      if (src) {
        const constructedUrl = constructVideoUrlFromThumbnail(src);
        console.log(`构造的视频URL:`, constructedUrl);
      }
    });

    // 检查全局脚本中的视频URL
    const scripts = document.querySelectorAll("script");
    let foundVideoUrls = [];

    scripts.forEach((script, index) => {
      const content = script.textContent;
      const videoUrls = content.match(
        /https?:\/\/[^"'\s]*\.(?:m3u8|mp4)[^"'\s]*/g,
      );

      if (videoUrls) {
        console.log(`脚本 ${index} 中找到视频URL:`, videoUrls);
        foundVideoUrls = foundVideoUrls.concat(videoUrls);
      }
    });

    console.log("所有找到的视频URL:", foundVideoUrls);
    return {
      videoPlayers: videoElements.length,
      thumbnails: thumbnailImages.length,
      videoUrls: foundVideoUrls,
    };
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
